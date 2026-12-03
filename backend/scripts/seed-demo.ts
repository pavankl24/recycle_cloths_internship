/**
 * DEMO seed, for local development and the reviewer-friendly deployment:
 *  - fictional demo organizations and donors (backend/scripts/demo-data.ts)
 *    with a few donations in different states;
 *  - optionally a demo admin (only when DEMO_ADMIN_PASSWORD is set).
 * Every account it creates is flagged demo_account: its password cannot be
 * changed and it cannot be deleted from the app, so reviewers cannot lock
 * each other out. Run the production seed (`npm run db:seed`) first.
 *
 *   DEMO_PASSWORD=... [DEMO_ADMIN_PASSWORD=...] npm run db:seed:demo
 *
 * Passwords come from the environment only. Safe to re-run: existing accounts
 * are left as they are (passwords are NOT reset) and donations are only added
 * for demo donors who have none.
 */
import type pg from 'pg';
import { encryptField } from '../src/lib/fieldCrypto';
import { hashPassword } from '../src/lib/password';
import { DEMO_DONATIONS, DEMO_DONORS, DEMO_ORGS } from './demo-data';
import { connect, initFieldCrypto, requireEnv } from './env';
import { pbkdf2Iterations, seedCategories } from './seed';

/** The shared demo admin's login email (password: DEMO_ADMIN_PASSWORD). */
export const DEMO_ADMIN_EMAIL = 'demo.admin@example.org';

async function main() {
  const db = await connect();
  await initFieldCrypto();
  try {
    const password = requireEnv('DEMO_PASSWORD');
    if (password.length < 8) throw new Error('DEMO_PASSWORD must be at least 8 characters.');
    const iterations = pbkdf2Iterations();
    await db.query('BEGIN');
    await seedCategories(db); // the demo items need them; no-op when present

    let adminId: string | null = null;
    const adminPassword = process.env.DEMO_ADMIN_PASSWORD;
    if (adminPassword) {
      if (adminPassword.length < 12) throw new Error('DEMO_ADMIN_PASSWORD must be at least 12 characters.');
      const { hash, salt } = await hashPassword(adminPassword, iterations);
      await db.query(
        `INSERT INTO users (role, name, email, password_hash, salt, demo_account)
         VALUES ('admin', 'Demo Admin', $1, $2, $3, true)
         ON CONFLICT (email) DO NOTHING`,
        [DEMO_ADMIN_EMAIL, hash, salt],
      );
      console.log(`Demo admin: ${DEMO_ADMIN_EMAIL}`);
    } else {
      console.log('Demo admin skipped (set DEMO_ADMIN_PASSWORD, 12+ chars, to create one).');
    }
    // Organizations need a reviewer for "verified": the demo admin, else the first admin.
    adminId =
      (await db.query<{ id: string }>(`SELECT id FROM users WHERE role = 'admin' ORDER BY (email = $1) DESC, created_at LIMIT 1`, [DEMO_ADMIN_EMAIL]))
        .rows[0]?.id ?? null;
    if (!adminId) throw new Error('No admin account exists yet. Run `npm run db:seed` first.');

    await seedDemo(db, adminId, password, iterations);
    // Mark every demo login (also ones created by earlier versions of this script).
    const emails = [...DEMO_ORGS.map((o) => o.email), ...DEMO_DONORS.map((d) => d.email), DEMO_ADMIN_EMAIL];
    await db.query('UPDATE users SET demo_account = true WHERE email = ANY($1) AND NOT demo_account', [emails]);
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK').catch(() => undefined);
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
    `INSERT INTO users (role, name, email, phone, password_hash, salt, demo_account)
     VALUES ($1, $2, $3, $4, $5, $6, true)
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
