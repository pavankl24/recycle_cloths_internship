/**
 * Password hashing with PBKDF2-HMAC-SHA256 via the Web Crypto API.
 *
 * Works unchanged in Cloudflare Workers and Node 20+ (both expose
 * `crypto.subtle`), so the seed script and the API share this file.
 *
 * Stored format (users.password_hash):  pbkdf2_sha256$<iterations>$<base64 hash>
 * users.salt holds the random 16-byte per-user salt (base64).
 *
 * Embedding the iteration count means PBKDF2_ITERATIONS can be changed at any
 * time: old hashes still verify with their own count and are upgraded on the
 * next successful login (see auth.service.ts).
 */

const SCHEME = 'pbkdf2_sha256';
const SALT_BYTES = 16;
const HASH_BITS = 256;

/** Cloudflare Workers rejects PBKDF2 iteration counts above 100,000. */
export const MAX_ITERATIONS = 100_000;
export const MIN_ITERATIONS = 10_000;

export interface PasswordHash {
  hash: string; // full "pbkdf2_sha256$<iter>$<b64>" string
  salt: string; // base64
}

export async function hashPassword(password: string, iterations: number): Promise<PasswordHash> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await derive(password, salt, iterations);
  return { hash: `${SCHEME}$${iterations}$${toBase64(derived)}`, salt: toBase64(salt) };
}

/** Returns whether the password matches, plus the iteration count used by the stored hash. */
export async function verifyPassword(
  password: string,
  storedHash: string,
  storedSalt: string,
): Promise<{ ok: boolean; iterations: number }> {
  const parts = storedHash.split('$');
  const iterations = Number(parts[1]);
  if (parts.length !== 3 || parts[0] !== SCHEME || !Number.isInteger(iterations) || !parts[2]) {
    return { ok: false, iterations: 0 };
  }
  const expected = fromBase64(parts[2]);
  const actual = await derive(password, fromBase64(storedSalt), iterations);
  return { ok: timingSafeEqual(actual, expected), iterations };
}

/**
 * Burns roughly the same CPU as a real verification. Used when the email does
 * not exist, so response timing does not reveal which emails are registered.
 */
export async function dummyVerify(password: string, iterations: number): Promise<void> {
  await derive(password, new Uint8Array(SALT_BYTES), iterations);
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

/** Constant-time comparison (no early exit on the first differing byte). */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const byte of bytes) s += String.fromCharCode(byte);
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
