/**
 * Encrypts phone numbers and street addresses at rest, and re-encrypts them
 * after a key rotation. Safe to re-run: values already encrypted with the
 * CURRENT key are skipped.
 *
 *   npm run db:encrypt     (reads DATABASE_URL / DATA_ENCRYPTION_KEY[_PREVIOUS]
 *                           from backend/.env or the environment)
 *
 * Rotation (SECURITY.md): set the new key as DATA_ENCRYPTION_KEY and the old
 * one as DATA_ENCRYPTION_KEY_PREVIOUS (both on the Worker and here), deploy,
 * run this script, then remove DATA_ENCRYPTION_KEY_PREVIOUS.
 */
import { currentKeyId, decryptField, encryptField, isEncrypted } from '../src/lib/fieldCrypto';
import { connect, initFieldCrypto } from './env';

// Fixed identifiers only (never user input), so building SQL from them is safe.
const TARGETS: { table: string; columns: string[] }[] = [
  { table: 'users', columns: ['phone'] },
  { table: 'organizations', columns: ['contact_phone'] },
  { table: 'addresses', columns: ['line1', 'landmark', 'lat', 'lng'] },
  { table: 'phone_otps', columns: ['phone'] },
];

export async function encryptAll(db: { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> }): Promise<number> {
  const prefix = `enc:v1:${currentKeyId()}:`;
  let total = 0;
  for (const { table, columns } of TARGETS) {
    // Rows with at least one value that is plaintext or under an older key.
    const stale = columns.map((c) => `(${c} IS NOT NULL AND left(${c}, $1::int) <> $2)`).join(' OR ');
    const rows = (await db.query(`SELECT id, ${columns.join(', ')} FROM ${table} WHERE ${stale}`, [prefix.length, prefix]))
      .rows as Record<string, string | null>[];
    for (const row of rows) {
      const values: (string | null)[] = [];
      for (const c of columns) {
        const v = row[c] ?? null;
        values.push(v === null || v.startsWith(prefix) ? v : await encryptField(isEncrypted(v) ? await decryptField(v) : v));
      }
      const sets = columns.map((c, i) => `${c} = $${i + 2}`).join(', ');
      await db.query(`UPDATE ${table} SET ${sets} WHERE id = $1`, [row.id, ...values]);
    }
    console.log(`${table}: ${rows.length} row(s) (re)encrypted.`);
    total += rows.length;
  }
  return total;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/encrypt-pii.ts')) {
  const db = await connect();
  await initFieldCrypto();
  try {
    await encryptAll(db);
  } catch (err) {
    console.error('Encryption failed:', err instanceof Error ? err.message.split('\n')[0] : 'unknown error');
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
