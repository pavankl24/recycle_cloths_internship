/**
 * Field-level encryption at rest for personal data (phone numbers, street
 * address, landmark, coordinates) with AES-256-GCM from the Web Crypto API.
 *
 * Stored format:  enc:v1:<keyId>:<base64url iv>:<base64url ciphertext+tag>
 *   - keyId: first 8 hex chars of SHA-256(key), so the right key is picked on
 *     read and rotation can run while old rows still exist.
 *   - iv: 12 random bytes per value (never reused).
 *   - additional data: "<keyId>" binds the ciphertext to its key id.
 *
 * Key: DATA_ENCRYPTION_KEY secret, 32 random bytes in base64 / base64url.
 * Rotation: set the new key as DATA_ENCRYPTION_KEY and the old one as
 * DATA_ENCRYPTION_KEY_PREVIOUS, run `npm run db:encrypt -w backend` (re-encrypts
 * every value with the new key), then remove the previous key. See SECURITY.md.
 *
 * Values that do not start with "enc:" are returned unchanged on read
 * (rows written before encryption was switched on); `db:encrypt` converts them.
 * Searchable fields (city, PIN code) are deliberately NOT encrypted.
 */

const PREFIX = 'enc:v1:';
const enc = new TextEncoder();
const dec = new TextDecoder();

interface Key {
  id: string;
  key: CryptoKey;
}

let current: Key | null = null;
let byId = new Map<string, Key>();

function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Decodes and checks a key: must be exactly 32 bytes. Throws a message safe to log. */
export function parseKey(raw: string): Uint8Array {
  let bytes: Uint8Array;
  try {
    bytes = b64urlToBytes(raw.trim());
  } catch {
    throw new Error('DATA_ENCRYPTION_KEY must be base64 or base64url.');
  }
  if (bytes.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must decode to exactly 32 bytes.');
  return bytes;
}

async function importKey(raw: string): Promise<Key> {
  const bytes = parseKey(raw);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  // Array.from, not Uint8Array#map: the latter would coerce the hex strings back to numbers.
  const id = Array.from(digest.slice(0, 4), (b) => b.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', bytes as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  return { id, key };
}

let configuredFrom = '';

/** Called once per isolate (config middleware, cron, scripts, tests). Cheap when unchanged. */
export async function configureFieldCrypto(currentKey: string, previousKey?: string | null): Promise<void> {
  const fingerprint = `${currentKey}|${previousKey ?? ''}`;
  if (fingerprint === configuredFrom && current) return;
  const cur = await importKey(currentKey);
  const map = new Map([[cur.id, cur]]);
  if (previousKey) {
    const prev = await importKey(previousKey);
    map.set(prev.id, prev);
  }
  current = cur;
  byId = map;
  configuredFrom = fingerprint;
}

export const isEncrypted = (v: string | null | undefined) => typeof v === 'string' && v.startsWith(PREFIX);

/** The id of the key new values are encrypted with (for the rotation script). */
export const currentKeyId = () => current?.id ?? null;

export async function encryptField(value: string): Promise<string>;
export async function encryptField(value: string | null | undefined): Promise<string | null>;
export async function encryptField(value: string | null | undefined): Promise<string | null> {
  if (value === null || value === undefined) return null;
  if (!current) throw new Error('Field encryption is not configured (DATA_ENCRYPTION_KEY).');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(current.id) }, current.key, enc.encode(value)),
  );
  return `${PREFIX}${current.id}:${bytesToB64url(iv)}:${bytesToB64url(ct)}`;
}

export async function decryptField(value: string): Promise<string>;
export async function decryptField(value: string | null | undefined): Promise<string | null>;
export async function decryptField(value: string | null | undefined): Promise<string | null> {
  if (value === null || value === undefined) return null;
  if (!value.startsWith(PREFIX)) return value; // legacy plaintext row
  const [keyId, ivB64, ctB64] = value.slice(PREFIX.length).split(':');
  const key = keyId ? byId.get(keyId) : undefined;
  if (!key || !ivB64 || !ctB64) {
    // Never include the value itself in the error.
    throw new Error(`Cannot decrypt a field: unknown key id ${keyId ?? '?'}.`);
  }
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64urlToBytes(ivB64) as BufferSource, additionalData: enc.encode(keyId!) },
    key.key,
    b64urlToBytes(ctB64) as BufferSource,
  );
  return dec.decode(pt);
}

/** Decrypts a numeric coordinate stored as (encrypted) text. */
export async function decryptNumber(value: string | null | undefined): Promise<number | null> {
  const s = await decryptField(value);
  if (s === null || s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const encryptNumber = (n: number | null | undefined) => encryptField(n === null || n === undefined ? null : String(n));
