/**
 * Applies db/migrations/*.sql in filename order, once each, to DATABASE_URL.
 *
 *   npm run db:migrate                 # apply pending migrations
 *   npm run db:migrate -- --dry-run    # only list what would run
 *
 * Safe to re-run:
 *  - applied versions are recorded in schema_migrations (with a SHA-256 of the
 *    file), so each file runs once;
 *  - each file runs in its own transaction: a failing migration leaves no
 *    partial changes and stops the run;
 *  - a Postgres advisory lock stops two runs from overlapping;
 *  - if an ALREADY APPLIED file was edited afterwards, the run stops: write a
 *    new migration instead of changing history.
 *
 * DATABASE_URL comes from the environment, or backend/.env for local work.
 * For Neon use the DIRECT connection string (DEPLOYMENT.md step 5).
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect } from './env';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../db/migrations', import.meta.url));
const LOCK_KEY = 74_610_001; // any constant; shared by every migrate run
const dryRun = process.argv.includes('--dry-run');

const sha256 = (s: string) => createHash('sha256').update(s.replace(/\r\n/g, '\n')).digest('hex');

async function main() {
  const db = await connect();
  const target = new URL(process.env.DATABASE_URL!);
  console.log(`Target: ${target.hostname}${target.pathname} (user ${decodeURIComponent(target.username)})`);
  try {
    await db.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version    TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    await db.query('ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT');
    const applied = new Map(
      (await db.query<{ version: string; checksum: string | null }>('SELECT version, checksum FROM schema_migrations')).rows.map((r) => [
        r.version,
        r.checksum,
      ]),
    );

    const files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => /^\d+_.+\.sql$/.test(f))
      .sort();

    // Applied files must be unchanged (rows from before checksums get one recorded now).
    for (const file of files) {
      if (!applied.has(file)) continue;
      const sum = sha256(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
      const recorded = applied.get(file);
      if (recorded === null || recorded === undefined) {
        if (!dryRun) await db.query('UPDATE schema_migrations SET checksum = $2 WHERE version = $1', [file, sum]);
      } else if (recorded !== sum) {
        throw new Error(`${file} was changed after it was applied. Revert it and add a new migration instead.`);
      }
    }

    const pending = files.filter((f) => !applied.has(f));
    if (dryRun) {
      console.log(pending.length ? `Pending:\n  ${pending.join('\n  ')}` : 'Database is up to date.');
      return;
    }

    for (const file of pending) {
      const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
      process.stdout.write(`Applying ${file} ... `);
      try {
        await db.query('BEGIN');
        await db.query(sql);
        await db.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [file, sha256(sql)]);
        await db.query('COMMIT');
        console.log('done');
      } catch (err) {
        await db.query('ROLLBACK');
        console.log('FAILED');
        throw err;
      }
    }
    console.log(pending.length ? `Applied ${pending.length} migration(s).` : 'Database is up to date.');
  } finally {
    await db.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined);
    await db.end();
  }
}

main().catch((err) => {
  // Never print the connection string; pg error messages do not contain it.
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
