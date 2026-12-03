/**
 * Seeds the first admin account, the item categories and (when DEMO_PASSWORD
 * is set) fictional demo organizations and donors. Safe to re-run: existing
 * rows are left untouched (passwords are NOT reset).
 *
 *   npm run db:seed
 */
import type pg from 'pg';
import { encryptField } from '../src/lib/fieldCrypto';
import { hashPassword } from '../src/lib/password';
import { DEMO_DONATIONS, DEMO_DONORS, DEMO_ORGS } from './demo-data';
import { connect, initFieldCrypto, requireEnv } from './env';

const CATEGORIES: Record<string, string[]> = {
  Clothes: ['Men', 'Women', 'Kids', 'Winter Wear', 'Footwear'],
  'Household Items': ['Kitchenware', 'Bedding & Linen', 'Furniture', 'Small Appliances', 'Books & Stationery', 'Toys'],
};

async function main() {
  const db = await connect();
  await initFieldCrypto();
  try {
    await db.query('BEGIN');

    // ── Admin ────────────────────────────────────────────────────────────
    const email = requireEnv('ADMIN_EMAIL').trim().toLowerCase();
    const password = requireEnv('ADMIN_PASSWORD');
    if (password.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters.');
    const iterations = Number(process.env.PBKDF2_ITERATIONS ?? 20_000);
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
    [u.role, u.name, u.email, await encryptField(u.phone), hash, salt],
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
      [userId, await encryptField(o.address.line1), await encryptField(o.address.landmark), o.city, o.address.pincode],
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
        userId, o.type, o.name, o.registrationNo, o.city, o.description, d.contactName, await encryptField(d.phone),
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
        [userId, a.label, await encryptField(a.line1), await encryptField(a.landmark), a.city, a.pincode, a.isDefault],
      );
      if (a.isDefault) defaultId = res.rows[0]!.id;
    }
    await db.query('INSERT INTO donor_profiles (user_id, default_address_id) VALUES ($1, $2)', [userId, defaultId]);
    donors++;
  }
  console.log(`Demo data: ${orgs} new organization(s), ${donors} new donor(s).`);
  await seedDemoDonations(db, categoryIds);
}

/**
 * Demo donations in different statuses, written exactly as the state machine
 * would (donation row, collection request and status_history). Only for demo
 * donors who have no donations yet, so re-running never duplicates them.
 */
async function seedDemoDonations(db: pg.Client, categoryIds: Map<string, number>) {
  const HOUR = 3600_000;
  let created = 0;
  // Decided once up front: donors who already have donations get no demo ones.
  const emails = [...new Set(DEMO_DONATIONS.map((d) => d.donorEmail))];
  const alreadyHave = new Set(
    (
      await db.query<{ email: string }>(
        'SELECT u.email FROM users u WHERE u.email = ANY($1) AND EXISTS (SELECT 1 FROM donations x WHERE x.donor_id = u.id)',
        [emails],
      )
    ).rows.map((r) => r.email),
  );
  for (const d of DEMO_DONATIONS) {
    if (alreadyHave.has(d.donorEmail)) continue;
    const donor = (
      await db.query<{ id: string; address_id: string | null }>(
        `SELECT u.id,
                (SELECT id FROM addresses a WHERE a.user_id = u.id AND a.is_default AND a.archived_at IS NULL) AS address_id
           FROM users u WHERE u.email = $1`,
        [d.donorEmail],
      )
    ).rows[0];
    if (!donor) continue;

    let at = new Date(Date.now() - d.daysAgo * 24 * HOUR);
    const donation = await db.query<{ id: string }>(
      `INSERT INTO donations (donor_id, pickup_address_id, preferred_note, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $4) RETURNING id`,
      [donor.id, donor.address_id, d.preferredNote ?? null, at],
    );
    const id = donation.rows[0]!.id;
    await db.query(`INSERT INTO status_history (donation_id, from_status, to_status, changed_by, created_at) VALUES ($1, NULL, 'DRAFT', $2, $3)`, [
      id,
      donor.id,
      at,
    ]);
    for (const item of d.items) {
      await db.query('INSERT INTO donation_items (donation_id, category_id, quantity, condition, notes) VALUES ($1, $2, $3, $4, $5)', [
        id,
        categoryIds.get(item.category),
        item.quantity,
        item.condition,
        item.notes ?? null,
      ]);
    }

    let status = 'DRAFT';
    let org: { id: string; user_id: string } | null = null;
    for (const step of d.steps) {
      at = new Date(at.getTime() + 3 * HOUR);
      let changedBy: string | null = donor.id;
      if (step.to === 'REQUESTED') {
        org = (await db.query<{ id: string; user_id: string }>('SELECT id, user_id FROM organizations WHERE name = $1', [step.org])).rows[0]!;
        await db.query(
          `UPDATE donations SET status = 'REQUESTED', org_id = $2, expires_at = $3::timestamptz + interval '5 days', updated_at = $3 WHERE id = $1`,
          [id, org.id, at],
        );
        await db.query(`INSERT INTO collection_requests (donation_id, org_id, status, created_at) VALUES ($1, $2, 'pending', $3)`, [id, org.id, at]);
      } else if (step.to === 'ACCEPTED' || step.to === 'REJECTED') {
        changedBy = org!.user_id;
        const accepted = step.to === 'ACCEPTED';
        await db.query(
          `UPDATE donations SET status = $2, responded_at = $3, expires_at = NULL, status_reason = $4, updated_at = $3 WHERE id = $1`,
          [id, step.to, at, accepted ? null : step.reason],
        );
        await db.query(
          `UPDATE collection_requests SET status = $2, responded_at = $3, response_note = $4, rejection_reason = $5
            WHERE donation_id = $1 AND status = 'pending'`,
          [id, accepted ? 'accepted' : 'rejected', at, accepted ? step.reason ?? null : null, accepted ? null : step.reason],
        );
      } else if (step.to === 'CANCELLED') {
        await db.query(`UPDATE donations SET status = 'CANCELLED', expires_at = NULL, status_reason = $2, updated_at = $3 WHERE id = $1`, [
          id,
          step.reason ?? null,
          at,
        ]);
        await db.query(`UPDATE collection_requests SET status = 'cancelled' WHERE donation_id = $1 AND status IN ('pending', 'accepted')`, [id]);
      }
      await db.query(
        'INSERT INTO status_history (donation_id, from_status, to_status, changed_by, reason, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
        [id, status, step.to, changedBy, step.reason ?? null, at],
      );
      status = step.to;
    }
    created++;
  }
  console.log(`Demo donations: ${created} new.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
