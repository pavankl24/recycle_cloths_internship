import type { AppConfig } from '../config';
import { pgErrorCode, type Db } from '../db/client';
import * as usersRepo from '../db/users.repo';
import { AppError, errors } from '../lib/errors';
import { logError } from '../lib/log';
import { dummyVerify, hashPassword, verifyPassword } from '../lib/password';
import type { LoginInput, RegisterInput } from '../schemas/auth';
import { issueSession, revokeAllSessions, type IssuedSession } from './token.service';

export interface AuthResult extends IssuedSession {
  user: usersRepo.PublicUser;
}

/** Creates a donor or NGO account (+ its profile row) and logs it in. */
export async function register(db: Db, config: AppConfig, input: RegisterInput): Promise<AuthResult> {
  const { hash, salt } = await hashPassword(input.password, config.pbkdf2Iterations);

  let userId: string;
  try {
    userId = await db.transaction(async (tx) => {
      const id = await usersRepo.insertUser(tx, {
        role: input.role,
        name: input.name,
        email: input.email,
        phone: input.phone,
        passwordHash: hash,
        salt,
      });
      if (input.role === 'donor') {
        await usersRepo.insertDonorProfile(tx, id);
      } else if (input.organization) {
        // Phase 1 style sign-up with organization basics. New organizations
        // always start as "pending" until an admin verifies them.
        await usersRepo.insertOrganization(tx, { userId: id, ...input.organization });
      }
      // Otherwise the NGO completes its profile in the onboarding wizard.
      return id;
    });
  } catch (err) {
    if (pgErrorCode(err) === '23505') {
      // Residual enumeration risk, accepted and documented in SECURITY.md:
      // sign-up must tell a person their email is taken. It is rate limited.
      throw errors.conflict('An account with this email already exists. Try logging in instead.');
    }
    throw err;
  }

  const user = (await usersRepo.findPublicUserById(db, userId))!;
  return { ...(await issueSession(db, config, { id: user.id, role: user.role, tokenVersion: 0 })), user };
}

// ── Login + temporary lockout ────────────────────────────────────────────────

const INVALID_LOGIN = () => new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');

/**
 * Throttle key: HMAC(JWT_SECRET, email). The table never holds emails, and
 * unknown emails are throttled exactly like real ones, so a lockout response
 * does not reveal whether an account exists.
 */
async function throttleKey(config: AppConfig, email: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(config.jwtSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`login:${email.toLowerCase()}`)));
  return [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function lockedError(seconds: number): AppError {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return new AppError(
    429,
    'LOGIN_LOCKED',
    `Too many failed attempts. For your security, sign-in is paused for ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    { retryAfter: seconds },
  );
}

async function lockedFor(db: Db, key: string): Promise<number> {
  const row = (
    await db.query<{ seconds: number }>(
      `SELECT ceil(extract(epoch FROM locked_until - now()))::int AS seconds
         FROM auth_throttle WHERE key = $1 AND locked_until > now()`,
      [key],
    )
  )[0];
  return row?.seconds ?? 0;
}

/** Counts a failure inside a rolling window; locks once the limit is reached. */
async function recordFailure(db: Db, config: AppConfig, key: string): Promise<number> {
  const { maxFailures, lockMinutes } = config.loginLockout;
  const row = (
    await db.query<{ failures: number }>(
      `INSERT INTO auth_throttle (key, failures, window_start)
       VALUES ($1, 1, now())
       ON CONFLICT (key) DO UPDATE SET
         failures = CASE WHEN auth_throttle.window_start < now() - make_interval(mins => $2)
                         THEN 1 ELSE auth_throttle.failures + 1 END,
         window_start = CASE WHEN auth_throttle.window_start < now() - make_interval(mins => $2)
                             THEN now() ELSE auth_throttle.window_start END
       RETURNING failures`,
      [key, lockMinutes],
    )
  )[0]!;
  if (row.failures >= maxFailures) {
    await db.query(
      `UPDATE auth_throttle SET locked_until = now() + make_interval(mins => $2), failures = 0, window_start = now() WHERE key = $1`,
      [key, lockMinutes],
    );
    return lockMinutes * 60;
  }
  return 0;
}

export async function login(db: Db, config: AppConfig, input: LoginInput): Promise<AuthResult> {
  const key = await throttleKey(config, input.email);
  const locked = await lockedFor(db, key);
  if (locked > 0) throw lockedError(locked);

  const creds = await usersRepo.findCredentialsByEmail(db, input.email);
  let ok = false;
  let iterations = 0;
  if (creds && creds.status !== 'deleted') {
    ({ ok, iterations } = await verifyPassword(input.password, creds.password_hash, creds.salt));
  } else {
    // Same work as a real check so timing does not reveal whether the email exists.
    await dummyVerify(input.password, config.pbkdf2Iterations);
  }

  if (!ok || !creds) {
    const lockedNow = await recordFailure(db, config, key);
    if (lockedNow > 0) throw lockedError(lockedNow);
    throw INVALID_LOGIN();
  }
  await db.query('DELETE FROM auth_throttle WHERE key = $1', [key]);

  if (creds.status !== 'active') {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact support.');
  }

  // PBKDF2_ITERATIONS was changed since this hash was made: upgrade it now
  // that we have the plaintext. Failure here must not block the login.
  if (iterations !== config.pbkdf2Iterations) {
    try {
      const fresh = await hashPassword(input.password, config.pbkdf2Iterations);
      await usersRepo.updateUser(db, creds.id, { passwordHash: fresh.hash, salt: fresh.salt });
    } catch (err) {
      logError('password_rehash_failed', err);
    }
  }

  const user = (await usersRepo.findPublicUserById(db, creds.id))!;
  return { ...(await issueSession(db, config, { id: creds.id, role: creds.role, tokenVersion: creds.token_version })), user };
}

// ── Change password ──────────────────────────────────────────────────────────

/**
 * Verifies the current password, stores the new hash and ends EVERY session
 * (all devices): token_version is bumped and all refresh tokens revoked. The
 * caller gets a fresh session so the current tab stays signed in.
 */
export async function changePassword(
  db: Db,
  config: AppConfig,
  userId: string,
  input: { currentPassword: string; newPassword: string },
): Promise<AuthResult> {
  const creds = await usersRepo.findCredentialsById(db, userId);
  if (!creds || creds.status === 'deleted') throw errors.unauthorized();
  if (creds.demo_account) {
    throw new AppError(403, 'DEMO_ACCOUNT', 'The password of a shared demo account cannot be changed.');
  }
  const { ok } = await verifyPassword(input.currentPassword, creds.password_hash, creds.salt);
  if (!ok) throw errors.field('currentPassword', 'Current password is incorrect.');
  if (input.currentPassword === input.newPassword) {
    throw errors.field('newPassword', 'Choose a password different from your current one.');
  }

  const { hash, salt } = await hashPassword(input.newPassword, config.pbkdf2Iterations);
  const tokenVersion = await db.transaction(async (tx) => {
    await usersRepo.updateUser(tx, userId, { passwordHash: hash, salt });
    return revokeAllSessions(tx, userId);
  });

  const user = (await usersRepo.findPublicUserById(db, userId))!;
  return { ...(await issueSession(db, config, { id: userId, role: creds.role, tokenVersion })), user };
}
