/**
 * PRODUCTION seed: the first admin account and the item categories. Nothing
 * else (demo accounts and demo data: `npm run db:seed:demo`, separately).
 * Safe to re-run: existing rows are left untouched (passwords are NOT reset).
 *
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run db:seed
 *
 * ADMIN_PASSWORD comes from the environment only (never a file in the repo);
 * it must be 12+ characters and is hashed with PBKDF2_ITERATIONS (default
 * 20,000, the same as the Worker). Use the DIRECT Neon connection string.
 */
import type pg from 'pg';
import { hashPassword } from '../src/lib/password';
import { connect, requireEnv } from './env';

export const CATEGORIES: Record<string, string[]> = {
  Clothes: ['Men', 'Women', 'Kids', 'Winter Wear', 'Footwear'],
  'Household Items': ['Kitchenware', 'Bedding & Linen', 'Furniture', 'Small Appliances', 'Books & Stationery', 'Toys'],
};

export const pbkdf2Iterations = () => Number(process.env.PBKDF2_ITERATIONS ?? 20_000);

/** Creates the parent categories and their children (idempotent). */
export async function seedCategories(db: pg.Client): Promise<number> {
  let created = 0;
  for (const [parentName, children] of Object.entries(CATEGORIES)) {
    // Upsert-and-return so we get the id whether or not the row existed.
    const parent = await db.query<{ id: number; inserted: boolean }>(
      `INSERT INTO categories (name, parent_id) VALUES ($1, NULL)
       ON CONFLICT ON CONSTRAINT categories_parent_name_key DO UPDATE SET name = EXCLUDED.name
       RETURNING id, (xmax = 0) AS inserted`,
      [parentName],
    );
    const parentId = parent.rows[0]!.id;
    if (parent.rows[0]!.inserted) created++;
    for (const child of children) {
      const res = await db.query(
        `INSERT INTO categories (name, parent_id) VALUES ($1, $2)
         ON CONFLICT ON CONSTRAINT categories_parent_name_key DO NOTHING`,
        [child, parentId],
      );
      created += res.rowCount ?? 0;
    }
  }
  return created;
}

async function main() {
  const db = await connect();
  try {
    const email = requireEnv('ADMIN_EMAIL').trim().toLowerCase();
    const password = requireEnv('ADMIN_PASSWORD');
    if (password.length < 12 || /^<|change-?me|password/i.test(password)) {
      throw new Error('ADMIN_PASSWORD must be a real password of at least 12 characters.');
    }
    await db.query('BEGIN');
    const { hash, salt } = await hashPassword(password, pbkdf2Iterations());
    const admin = await db.query(
      `INSERT INTO users (role, name, email, password_hash, salt)
       VALUES ('admin', $1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [process.env.ADMIN_NAME?.trim() || 'Platform Admin', email, hash, salt],
    );
    console.log(admin.rowCount ? `Created admin ${email}` : `Admin ${email} already exists (unchanged)`);
    console.log(`Categories: ${await seedCategories(db)} new.`);
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await db.end();
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/seed.ts')) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
