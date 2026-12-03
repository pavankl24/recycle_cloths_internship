import type { Db } from '../db/client';
import * as donationsRepo from '../db/donations.repo';
import * as pickups from '../db/pickups.repo';
import { audit } from '../lib/audit';
import { errors } from '../lib/errors';
import { decryptField } from '../lib/fieldCrypto';
import { likePattern } from '../lib/validate';
import { notifyEvent, notifyUser } from '../notifications/notifier';
import type { AdminDonationsQuery, AdminDonorsQuery } from '../schemas/admin';
import { toPage } from '../schemas/common';
import * as complaints from './complaints.service';

/** Admin monitoring: donations, donors, organization activity, suspension. */

const ACTIVE = `('REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED', 'DISPUTED')`;

/** Shared WHERE builder for the donations monitor and its CSV report. */
export function donationFilters(q: Partial<AdminDonationsQuery>, params: unknown[], opts: { ignoreStatus?: boolean } = {}) {
  const where: string[] = [];
  const add = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (q.status && !opts.ignoreStatus) where.push(`d.status = ${add(q.status)}`);
  if (q.city) where.push(`a.city = ${add(q.city)}`);
  if (q.orgId) where.push(`d.org_id = ${add(q.orgId)}`);
  if (q.donor) {
    const p = add(likePattern(q.donor));
    where.push(`(du.name ILIKE ${p} OR du.email ILIKE ${p})`);
  }
  if (q.from) where.push(`d.created_at >= (${add(q.from)}::date)::timestamp AT TIME ZONE 'Asia/Kolkata'`);
  if (q.to) where.push(`d.created_at < ((${add(q.to)}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`);
  if (q.search) {
    const p = add(likePattern(q.search));
    where.push(`(o.name ILIKE ${p} OR du.name ILIKE ${p} OR a.city ILIKE ${p} OR d.id::text ILIKE ${p}
                 OR EXISTS (SELECT 1 FROM donation_items di JOIN categories c ON c.id = di.category_id
                             WHERE di.donation_id = d.id AND c.name ILIKE ${p}))`);
  }
  if (q.flagged) where.push('d.flagged_at IS NOT NULL');
  return where.length ? `WHERE ${where.join(' AND ')}` : '';
}

export const DONATION_FROM = `
  FROM donations d
  JOIN users du ON du.id = d.donor_id
  LEFT JOIN organizations o ON o.id = d.org_id
  LEFT JOIN addresses a ON a.id = d.pickup_address_id`;

export const DONATION_COLUMNS = `d.id, d.status, d.created_at, d.updated_at, d.scheduled_start, d.collected_at, d.distributed_at,
  d.beneficiaries_helped, d.flagged_at, d.flag_reason, du.id AS donor_id, du.name AS donor_name, o.id AS org_id, o.name AS org_name, a.city,
  COALESCE((SELECT sum(quantity) FROM donation_items WHERE donation_id = d.id), 0)::int AS item_count,
  COALESCE((SELECT string_agg(c.name || ' × ' || di.quantity, ', ' ORDER BY c.name)
              FROM donation_items di JOIN categories c ON c.id = di.category_id WHERE di.donation_id = d.id), '') AS items_summary,
  (SELECT score FROM ratings WHERE donation_id = d.id) AS rating,
  (SELECT count(*)::int FROM complaints WHERE donation_id = d.id AND status IN ('open', 'in_review')) AS open_complaints`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const toAdminDonation = (r: any) => ({
  id: r.id,
  status: r.status,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
  scheduledStart: r.scheduled_start?.toISOString() ?? null,
  collectedAt: r.collected_at?.toISOString() ?? null,
  distributedAt: r.distributed_at?.toISOString() ?? null,
  beneficiariesHelped: r.beneficiaries_helped,
  flaggedAt: r.flagged_at?.toISOString() ?? null,
  flagReason: r.flag_reason,
  donor: { id: r.donor_id, name: r.donor_name },
  organization: r.org_id ? { id: r.org_id, name: r.org_name } : null,
  city: r.city,
  itemCount: r.item_count,
  itemsSummary: r.items_summary,
  rating: r.rating,
  openComplaints: r.open_complaints,
});

export async function listDonations(db: Db, q: AdminDonationsQuery) {
  const params: unknown[] = [];
  const where = donationFilters(q, params);
  const totals = (
    await db.query<{ n: number; items: number }>(
      `SELECT count(*)::int AS n,
              COALESCE(sum((SELECT sum(quantity) FROM donation_items WHERE donation_id = d.id)), 0)::int AS items
         ${DONATION_FROM} ${where}`,
      params,
    )
  )[0]!;
  // Per-status counts for the same filters (ignoring the status filter itself).
  const cParams: unknown[] = [];
  const cWhere = donationFilters(q, cParams, { ignoreStatus: true });
  const countRows = await db.query<{ status: string; n: number }>(`SELECT d.status, count(*)::int AS n ${DONATION_FROM} ${cWhere} GROUP BY d.status`, cParams);
  params.push(q.pageSize, (q.page - 1) * q.pageSize);
  const rows = await db.query(
    `SELECT ${DONATION_COLUMNS} ${DONATION_FROM} ${where}
      ORDER BY d.flagged_at DESC NULLS LAST, d.created_at DESC, d.id
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return {
    ...toPage(rows.map(toAdminDonation), totals.n, q.page, q.pageSize),
    totals: { donations: totals.n, items: totals.items, byStatus: Object.fromEntries(countRows.map((r) => [r.status, r.n])) },
  };
}

export async function donationDetail(db: Db, id: string) {
  const row = (await db.query(`SELECT ${DONATION_COLUMNS}, du.email AS donor_email, du.phone AS donor_phone, d.preferred_note, d.status_reason ${DONATION_FROM} WHERE d.id = $1`, [id]))[0];
  if (!row) throw errors.notFound('Donation not found.');
  const items = (await db.query(
    `SELECT di.id, di.category_id AS "categoryId", c.name AS "categoryName", p.name AS "parentName", di.quantity, di.condition, di.notes
       FROM donation_items di JOIN categories c ON c.id = di.category_id LEFT JOIN categories p ON p.id = c.parent_id
      WHERE di.donation_id = $1 ORDER BY p.name NULLS FIRST, c.name`,
    [id],
  ));
  const addressRow = (await db.query<{ line1: string; landmark: string | null; city: string; pincode: string }>(
    `SELECT a.line1, a.landmark, a.city, a.pincode FROM donations d JOIN addresses a ON a.id = d.pickup_address_id WHERE d.id = $1`,
    [id],
  ))[0];
  const address = addressRow
    ? { ...addressRow, line1: await decryptField(addressRow.line1), landmark: await decryptField(addressRow.landmark) }
    : null;
  const requests = await db.query(
    `SELECT cr.id, o.name AS "orgName", cr.status, cr.rejection_reason AS "rejectionReason", cr.response_note AS "note", cr.created_at AS "createdAt", cr.responded_at AS "respondedAt"
       FROM collection_requests cr JOIN organizations o ON o.id = cr.org_id WHERE cr.donation_id = $1 ORDER BY cr.created_at`,
    [id],
  );
  const complaintRows = await db.query<{ id: string }>('SELECT id FROM complaints WHERE donation_id = $1 ORDER BY created_at', [id]);
  const complaintList = [];
  for (const c of complaintRows) complaintList.push(await complaints.byId(db, c.id));
  return {
    donation: {
      ...toAdminDonation(row),
      donor: { id: row.donor_id, name: row.donor_name, email: row.donor_email, phone: await decryptField(row.donor_phone) },
      preferredNote: row.preferred_note,
      statusReason: row.status_reason,
      items,
      pickupAddress: address,
      requests,
      history: await donationsRepo.historyFor(db, id),
      ...(await pickups.pickupInfo(db, id)),
      complaints: complaintList,
    },
  };
}

export async function listDonors(db: Db, q: AdminDonorsQuery) {
  const params: unknown[] = [];
  const where = [`u.role = 'donor'`];
  if (q.search) {
    params.push(likePattern(q.search));
    where.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
  }
  if (q.city) {
    params.push(q.city);
    where.push(`EXISTS (SELECT 1 FROM addresses a WHERE a.user_id = u.id AND a.city = $${params.length})`);
  }
  const w = where.join(' AND ');
  const total = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM users u WHERE ${w}`, params))[0]!.n;
  params.push(q.pageSize, (q.page - 1) * q.pageSize);
  const rows = await db.query<{
    id: string;
    name: string;
    email: string;
    phone: string | null;
    status: string;
    created_at: Date;
    city: string | null;
    donations: number;
    distributed: number;
    items_given: number;
    open_complaints: number;
    last_activity: Date | null;
  }>(
    `SELECT u.id, u.name, u.email, u.phone, u.status, u.created_at,
            (SELECT city FROM addresses WHERE user_id = u.id AND is_default AND archived_at IS NULL) AS city,
            (SELECT count(*)::int FROM donations WHERE donor_id = u.id AND status <> 'DRAFT') AS donations,
            (SELECT count(*)::int FROM donations WHERE donor_id = u.id AND status = 'DISTRIBUTED') AS distributed,
            COALESCE((SELECT sum(di.quantity) FROM donation_items di JOIN donations d ON d.id = di.donation_id
                       WHERE d.donor_id = u.id AND d.status IN ('COLLECTED', 'DISTRIBUTED')), 0)::int AS items_given,
            (SELECT count(*)::int FROM complaints WHERE raised_by = u.id AND status IN ('open', 'in_review')) AS open_complaints,
            (SELECT max(updated_at) FROM donations WHERE donor_id = u.id) AS last_activity
       FROM users u WHERE ${w}
      ORDER BY last_activity DESC NULLS LAST, u.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  const phones = await Promise.all(rows.map((r) => decryptField(r.phone)));
  return toPage(
    rows.map((r, i) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      phone: phones[i] ?? null,
      status: r.status,
      createdAt: r.created_at.toISOString(),
      city: r.city,
      donations: r.donations,
      distributed: r.distributed,
      itemsGiven: r.items_given,
      openComplaints: r.open_complaints,
      lastActivity: r.last_activity?.toISOString() ?? null,
    })),
    total,
    q.page,
    q.pageSize,
  );
}

/** Activity counts per organization (merged into the admin organization list). */
export async function orgActivity(db: Db, orgIds: string[]) {
  if (!orgIds.length) return new Map();
  const rows = await db.query<{ org_id: string; requests: number; accepted: number; active: number; distributed: number; flagged: number; avg_rating: string | null }>(
    `SELECT o.id AS org_id,
            (SELECT count(*)::int FROM collection_requests WHERE org_id = o.id) AS requests,
            (SELECT count(*)::int FROM collection_requests WHERE org_id = o.id AND status = 'accepted') AS accepted,
            (SELECT count(*)::int FROM donations WHERE org_id = o.id AND status IN ${ACTIVE}) AS active,
            (SELECT count(*)::int FROM donations WHERE org_id = o.id AND status = 'DISTRIBUTED') AS distributed,
            (SELECT count(*)::int FROM donations WHERE org_id = o.id AND flagged_at IS NOT NULL) AS flagged,
            (SELECT round(avg(r.score), 2) FROM ratings r JOIN donations d ON d.id = r.donation_id WHERE d.org_id = o.id) AS avg_rating
       FROM organizations o WHERE o.id = ANY($1::uuid[])`,
    [orgIds],
  );
  return new Map(
    rows.map((r) => [
      r.org_id,
      { requests: r.requests, accepted: r.accepted, active: r.active, distributed: r.distributed, flagged: r.flagged, avgRating: r.avg_rating === null ? null : Number(r.avg_rating) },
    ]),
  );
}

/**
 * Suspends an organization: hidden from donors and blocked from new requests
 * and from moving donations forward; its active donations are flagged for
 * admin review; the NGO and affected donors are told.
 */
export async function setSuspended(db: Db, adminId: string, orgId: string, suspended: boolean, reason: string) {
  await db.transaction(async (tx) => {
    const org = (await tx.query<{ id: string; user_id: string; name: string; suspended: boolean }>('SELECT id, user_id, name, suspended FROM organizations WHERE id = $1 FOR UPDATE', [orgId]))[0];
    if (!org) throw errors.notFound('Organization not found.');
    if (org.suspended === suspended) throw errors.conflict(`This organization is already ${suspended ? 'suspended' : 'active'}.`, 'NO_CHANGE');
    await tx.query('UPDATE organizations SET suspended = $2, updated_at = now() WHERE id = $1', [orgId, suspended]);

    let flagged: string[] = [];
    if (suspended) {
      flagged = (
        await tx.query<{ id: string }>(
          `UPDATE donations SET flagged_at = now(), flag_reason = $2
            WHERE org_id = $1 AND status IN ${ACTIVE} AND flagged_at IS NULL RETURNING id`,
          [orgId, `Organization suspended: ${reason}`.slice(0, 300)],
        )
      ).map((r) => r.id);
      for (const id of flagged) await notifyEvent(tx, 'donation_flagged', id, { to: ['donor'] });
      await notifyUser(tx, org.user_id, 'org_suspended', `${org.name} has been suspended. Reason: ${reason} Donors can’t send you new requests until this is resolved. Please contact support.`, '/ngo/status');
    } else {
      flagged = (
        await tx.query<{ id: string }>(
          `UPDATE donations SET flagged_at = NULL, flag_reason = NULL
            WHERE org_id = $1 AND flagged_at IS NOT NULL AND flag_reason LIKE 'Organization suspended:%' RETURNING id`,
          [orgId],
        )
      ).map((r) => r.id);
      await notifyUser(tx, org.user_id, 'org_unsuspended', `${org.name} is active again. Donors can find you and send requests.${reason ? ` Note: ${reason}` : ''}`, '/ngo/status');
    }
    await audit(tx, adminId, suspended ? 'organization.suspend' : 'organization.unsuspend', 'organization', orgId, { reason, donations: flagged });
  });
}

/** Admin clears a donation's review flag. */
export async function clearFlag(db: Db, adminId: string, id: string) {
  await db.transaction(async (tx) => {
    const rows = await tx.query('UPDATE donations SET flagged_at = NULL, flag_reason = NULL WHERE id = $1 AND flagged_at IS NOT NULL RETURNING id', [id]);
    if (!rows.length) throw errors.notFound('Flagged donation not found.');
    await audit(tx, adminId, 'donation.clear_flag', 'donation', id);
  });
  return donationDetail(db, id);
}
