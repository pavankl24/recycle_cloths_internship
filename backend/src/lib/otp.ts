/**
 * One-time codes for phone verification.
 * Codes are 6 random digits (uniform, from crypto.getRandomValues) and only a
 * keyed SHA-256 hash is stored, so a database leak does not reveal live codes.
 */

export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 10 * 60; // code valid for 10 minutes
export const OTP_MAX_ATTEMPTS = 5; // wrong guesses allowed per code
export const OTP_RESEND_SECONDS = 60; // minimum gap between sends
export const OTP_MAX_PER_HOUR = 5; // sends per user per hour

/** Uniform 6-digit code (rejection sampling avoids modulo bias). */
export function generateCode(): string {
  const limit = Math.floor(0xffffffff / 1_000_000) * 1_000_000;
  const buf = new Uint32Array(1);
  let n: number;
  do {
    crypto.getRandomValues(buf);
    n = buf[0]!;
  } while (n >= limit);
  return String(n % 1_000_000).padStart(OTP_LENGTH, '0');
}

/** HMAC-SHA256(secret, "<userId>:<code>") as hex. Binding to the user stops cross-account reuse. */
export async function hashCode(secret: string, userId: string, code: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${userId}:${code}`));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two equal-length hex strings. */
export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
