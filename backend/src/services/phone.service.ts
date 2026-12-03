import type { AppConfig } from '../config';
import type { Db } from '../db/client';
import { AppError, errors } from '../lib/errors';
import {
  OTP_MAX_ATTEMPTS,
  OTP_MAX_PER_HOUR,
  OTP_RESEND_SECONDS,
  OTP_TTL_SECONDS,
  generateCode,
  hashCode,
  safeEqualHex,
} from '../lib/otp';
import { decryptField, encryptField } from '../lib/fieldCrypto';
import { createSmsSender } from '../lib/sms';

/**
 * Mobile number verification.
 *
 *  send:   new 6-digit code for the user's current phone; at most one send per
 *          60 s and 5 per hour; earlier unused codes stop working.
 *  verify: the latest code only; 10-minute expiry; 5 wrong tries, then a new
 *          code is needed. Success stamps users.phone_verified_at.
 */

interface UserPhoneRow {
  phone: string | null;
  phone_verified_at: Date | null;
}

async function loadUser(db: Db, userId: string): Promise<UserPhoneRow> {
  const rows = await db.query<UserPhoneRow>('SELECT phone, phone_verified_at FROM users WHERE id = $1', [userId]);
  if (!rows[0]) throw errors.unauthorized('Your account no longer exists. Please log in again.');
  return { ...rows[0], phone: await decryptField(rows[0].phone) };
}

export interface SendResult {
  sentTo: string; // masked, e.g. "+91 98••• ••210"
  expiresInSeconds: number;
  resendInSeconds: number;
  /** Only when OTP_DEV_ECHO is on (local development with the console sender). */
  devCode?: string;
}

const mask = (p: string) => (/^\+91\d{10}$/.test(p) ? `+91 ${p.slice(3, 5)}••• ••${p.slice(-3)}` : `••••${p.slice(-3)}`);

export async function sendCode(db: Db, config: AppConfig, userId: string): Promise<SendResult> {
  const code = generateCode();

  const phone = await db.transaction(async (tx) => {
    // Serialise sends per user so the limits below cannot be raced.
    await tx.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const user = await loadUser(tx, userId);
    if (!user.phone) throw errors.field('phone', 'Add a mobile number to your profile first.');
    if (user.phone_verified_at) throw errors.conflict('Your mobile number is already verified.', 'PHONE_ALREADY_VERIFIED');

    const recent = await tx.query<{ last_sent: Date | null; sent_last_hour: number }>(
      `SELECT max(created_at) AS last_sent,
              count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS sent_last_hour
         FROM phone_otps WHERE user_id = $1`,
      [userId],
    );
    const { last_sent, sent_last_hour } = recent[0]!;
    if (last_sent) {
      const wait = OTP_RESEND_SECONDS - Math.floor((Date.now() - last_sent.getTime()) / 1000);
      if (wait > 0) {
        throw new AppError(429, 'OTP_COOLDOWN', `Please wait ${wait} seconds before requesting another code.`, { retryAfter: wait });
      }
    }
    if (sent_last_hour >= OTP_MAX_PER_HOUR) {
      throw new AppError(429, 'OTP_LIMIT', 'Too many codes requested. Please try again in an hour.');
    }

    // Retire older codes, then store the new one (hashed).
    await tx.query('UPDATE phone_otps SET consumed_at = now() WHERE user_id = $1 AND consumed_at IS NULL', [userId]);
    await tx.query(
      `INSERT INTO phone_otps (user_id, phone, code_hash, expires_at)
       VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
      [userId, await encryptField(user.phone), await hashCode(config.jwtSecret, userId, code), OTP_TTL_SECONDS],
    );
    return user.phone;
  });

  try {
    await createSmsSender(config.sms).send(phone, `${code} is your Donate & Reuse verification code. It expires in 10 minutes. Do not share it with anyone.`);
  } catch {
    throw new AppError(502, 'SMS_FAILED', 'We could not send the SMS right now. Please try again in a minute.');
  }

  return {
    sentTo: mask(phone),
    expiresInSeconds: OTP_TTL_SECONDS,
    resendInSeconds: OTP_RESEND_SECONDS,
    ...(config.otpDevEcho ? { devCode: code } : {}),
  };
}

export async function verifyCode(db: Db, config: AppConfig, userId: string, code: string): Promise<void> {
  const hash = await hashCode(config.jwtSecret, userId, code);

  // Returns an error to throw AFTER the transaction commits, so a wrong guess
  // still counts against the attempt limit (a throw inside would roll it back).
  const failure = await db.transaction(async (tx): Promise<AppError | null> => {
    const user = await loadUser(tx, userId);
    if (user.phone_verified_at) return null; // already verified: idempotent success

    const rows = await tx.query<{ id: string; phone: string; code_hash: string; attempts: number; expired: boolean }>(
      `SELECT id, phone, code_hash, attempts, expires_at < now() AS expired
         FROM phone_otps
        WHERE user_id = $1 AND consumed_at IS NULL
        ORDER BY created_at DESC LIMIT 1
        FOR UPDATE`,
      [userId],
    );
    const otp = rows[0];
    const fresh = () => new AppError(410, 'OTP_EXPIRED', 'This code has expired. Please request a new one.');

    if (!otp || (await decryptField(otp.phone)) !== user.phone) return fresh(); // no code, or phone changed since sending
    if (otp.expired) {
      await tx.query('UPDATE phone_otps SET consumed_at = now() WHERE id = $1', [otp.id]);
      return fresh();
    }
    if (otp.attempts >= OTP_MAX_ATTEMPTS) {
      return new AppError(429, 'OTP_TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Please request a new code.');
    }

    if (!safeEqualHex(otp.code_hash, hash)) {
      const attempts = otp.attempts + 1;
      await tx.query('UPDATE phone_otps SET attempts = $2 WHERE id = $1', [otp.id, attempts]);
      const left = OTP_MAX_ATTEMPTS - attempts;
      return left > 0
        ? new AppError(422, 'VALIDATION_ERROR', 'Some fields are missing or invalid.', [
            { field: 'code', message: `That code is not correct. ${left} ${left === 1 ? 'try' : 'tries'} left.` },
          ])
        : new AppError(429, 'OTP_TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Please request a new code.');
    }

    await tx.query('UPDATE phone_otps SET consumed_at = now() WHERE id = $1', [otp.id]);
    await tx.query('UPDATE users SET phone_verified_at = now(), updated_at = now() WHERE id = $1', [userId]);
    return null;
  });

  if (failure) throw failure;
}
