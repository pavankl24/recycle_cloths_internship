/**
 * Seeds the first admin account and the item categories. Safe to re-run:
 * existing rows are left untouched (the admin password is NOT reset).
 *
 *   npm run db:seed
 */
import { hashPassword } from '../src/lib/password';
import { connect, requireEnv } from './env';

const CATEGORIES: Record<string, string[]> = {
  Clothes: ['Men', 'Women', 'Kids', 'Winter Wear', 'Footwear'],
  'Household Items': ['Kitchenware', 'Bedding & Linen', 'Furniture', 'Small Appliances', 'Books & Stationery', 'Toys'],
};

async function main() {
  const db = await connect();
  try {
    await db.query('BEGIN');

    // ── Admin ────────────────────────────────────────────────────────────
    const email = requireEnv('ADMIN_EMAIL').trim().toLowerCase();
    const password = requireEnv('ADMIN_PASSWORD');
    if (password.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters.');
    const iterations = Number(process.env.PBKDF2_ITERATIONS ?? 50_000);
    const { hash, salt } = await hashPassword(password, iterations);

    const admin = await db.query(
      `INSERT INTO users (role, name, email, password_hash, salt)
       VALUES ('admin', $1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [process.env.ADMIN_NAME?.trim() || 'Platform Admin', email, hash, salt],
    );
    console.log(admin.rowCount ? `Created admin ${email}` : `Admin ${email} already exists (unchanged)`);

    // ── Categories ───────────────────────────────────────────────────────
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
    console.log(`Categories: ${created} new.`);

    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
