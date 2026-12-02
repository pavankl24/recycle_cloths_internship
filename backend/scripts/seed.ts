/**
 * Seeds the first admin account, the item categories and (when DEMO_PASSWORD
 * is set) fictional demo organizations and donors. Safe to re-run: existing
 * rows are left untouched (passwords are NOT reset).
 *
 *   npm run db:seed
 */
import type pg from 'pg';
import { hashPassword } from '../src/lib/password';
import { DEMO_DONORS, DEMO_ORGS } from './demo-data';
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

    // ── Demo organizations & donors (only when DEMO_PASSWORD is set) ─────
    const demoPassword = process.env.DEMO_PASSWORD;
    if (demoPassword && demoPassword.length >= 8) {
      const adminId = (await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email])).rows[0]!.id;
      await seedDemo(db, adminId, demoPassword, iterations);
    } else {
      console.log('Demo data skipped (set DEMO_PASSWORD, 8+ chars, to seed demo NGOs and donors).');
    }

    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    await db.end();
  }
}

/** Inserts demo users only if their email is new, so re-running is safe. */
async function insertDemoUser(
  db: pg.Client,
  u: { role: 'donor' | 'ngo'; name: string; email: string; phone: string },
  password: string,
  iterations: number,
): Promise<string | null> {
  const { hash, salt } = await hashPassword(password, iterations);
  const res = await db.query<{ id: string }>(
    `INSERT INTO users (role, name, email, phone, password_hash, salt)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [u.role, u.name, u.email, u.phone, hash, salt],
  );
  return res.rows[0]?.id ?? null;
}

async function seedDemo(db: pg.Client, adminId: string, password: string, iterations: number) {
  const categoryIds = new Map(
    (await db.query<{ id: number; name: string }>('SELECT id, name FROM categories')).rows.map((r) => [r.name, r.id]),
  );

  let orgs = 0;
  for (const d of DEMO_ORGS) {
    const userId = await insertDemoUser(db, { role: 'ngo', name: d.contactName, email: d.email, phone: d.phone }, password, iterations);
    if (!userId) continue;
    const o = d.org;
    const address = await db.query<{ id: string }>(
      `INSERT INTO addresses (user_id, label, line1, landmark, city, pincode)
       VALUES ($1, 'Work', $2, $3, $4, $5) RETURNING id`,
      [userId, o.address.line1, o.address.landmark, o.city, o.address.pincode],
    );
    const reviewed = o.status !== 'pending';
    const org = await db.query<{ id: string }>(
      `INSERT INTO organizations
         (user_id, type, name, registration_no, city, description, contact_person, contact_phone,
          address_id, service_cities, website, verification_status, rejection_reason,
          verified_by, verified_at, submitted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, now() - interval '3 days')
       RETURNING id`,
      [
        userId, o.type, o.name, o.registrationNo, o.city, o.description, d.contactName, d.phone,
        address.rows[0]!.id, o.serviceCities, o.website, o.status, o.rejectionReason ?? null,
        reviewed ? adminId : null, reviewed ? new Date() : null,
      ],
    );
    const orgId = org.rows[0]!.id;
    for (const name of o.categories) {
      const id = categoryIds.get(name);
      if (id) await db.query('INSERT INTO org_categories (org_id, category_id) VALUES ($1, $2)', [orgId, id]);
    }
    if (reviewed) {
      await db.query(
        'INSERT INTO verification_log (org_id, admin_id, decision, reason) VALUES ($1, $2, $3, $4)',
        [orgId, adminId, o.status === 'verified' ? 'approve' : 'reject', o.rejectionReason ?? null],
      );
    }
    orgs++;
  }

  let donors = 0;
  for (const d of DEMO_DONORS) {
    const userId = await insertDemoUser(db, { role: 'donor', name: d.name, email: d.email, phone: d.phone }, password, iterations);
    if (!userId) continue;
    let defaultId: string | null = null;
    for (const a of d.addresses) {
      const res = await db.query<{ id: string }>(
        `INSERT INTO addresses (user_id, label, line1, landmark, city, pincode, is_default)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [userId, a.label, a.line1, a.landmark, a.city, a.pincode, a.isDefault],
      );
      if (a.isDefault) defaultId = res.rows[0]!.id;
    }
    await db.query('INSERT INTO donor_profiles (user_id, default_address_id) VALUES ($1, $2)', [userId, defaultId]);
    donors++;
  }
  console.log(`Demo data: ${orgs} new organization(s), ${donors} new donor(s).`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
