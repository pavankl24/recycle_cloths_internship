import { decryptField } from '../lib/fieldCrypto';
import { likePattern } from '../lib/validate';
import type { HistoryQuery } from '../schemas/scheduling';
import type { DonationStatus } from '../services/donationStateMachine';
import type { Db } from './client';

/** Scheduling, outcome, rating and history reads (Phase 4). */

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export interface SlotProposal {
  id: string;
  proposedRole: 'donor' | 'ngo';
  kind: 'initial' | 'reschedule';
  slotStart: string;
  slotEnd: string;
  status: 'pending' | 'accepted' | 'declined' | 'superseded';
  note: string | null;
  reason: string | null;
  declineReason: string | null;
  createdAt: string;
  respondedAt: string | null;
}

export interface PickupInfo {
  scheduledStart: string | null;
  scheduledEnd: string | null;
  rescheduleCount: number;
  collectedAt: string | null;
  collectedNote: string | null;
  distributedAt: string | null;
  distributionNote: string | null;
  beneficiariesHelped: number | null;
  slots: SlotProposal[];
  rating: { score: number; comment: string | null; createdAt: string } | null;
}

export async function pickupInfo(db: Db, donationId: string): Promise<PickupInfo> {
  const d = (
    await db.query<{
      scheduled_start: Date | null;
      scheduled_end: Date | null;
      reschedule_count: number;
      collected_at: Date | null;
      collected_note: string | null;
      distributed_at: Date | null;
      distribution_note: string | null;
      beneficiaries_helped: number | null;
      score: number | null;
      comment: string | null;
      rated_at: Date | null;
    }>(
      `SELECT d.scheduled_start, d.scheduled_end, d.reschedule_count, d.collected_at, d.collected_note,
              d.distributed_at, d.distribution_note, d.beneficiaries_helped,
              r.score, r.comment, r.created_at AS rated_at
         FROM donations d LEFT JOIN ratings r ON r.donation_id = d.id
        WHERE d.id = $1`,
      [donationId],
    )
  )[0]!;
  // Proposals of the current organization only (earlier NGOs' ones aren't shown).
  const slots = await db.query<{
    id: string;
    proposed_role: SlotProposal['proposedRole'];
    kind: SlotProposal['kind'];
    slot_start: Date;
    slot_end: Date;
    status: SlotProposal['status'];
    note: string | null;
    reason: string | null;
    decline_reason: string | null;
    created_at: Date;
    responded_at: Date | null;
  }>(
    `SELECT s.id, s.proposed_role, s.kind, s.slot_start, s.slot_end, s.status, s.note, s.reason, s.decline_reason,
            s.created_at, s.responded_at
       FROM slot_proposals s
      WHERE s.donation_id = $1
        AND s.created_at >= COALESCE((SELECT max(created_at) FROM collection_requests WHERE donation_id = $1), '-infinity')
      ORDER BY s.created_at, s.id`,
    [donationId],
  );
  return {
    scheduledStart: iso(d.scheduled_start),
    scheduledEnd: iso(d.scheduled_end),
    rescheduleCount: d.reschedule_count,
    collectedAt: iso(d.collected_at),
    collectedNote: d.collected_note,
    distributedAt: iso(d.distributed_at),
    distributionNote: d.distribution_note,
    beneficiariesHelped: d.beneficiaries_helped,
    slots: slots.map((s) => ({
      id: s.id,
      proposedRole: s.proposed_role,
      kind: s.kind,
      slotStart: s.slot_start.toISOString(),
      slotEnd: s.slot_end.toISOString(),
      status: s.status,
      note: s.note,
      reason: s.reason,
      declineReason: s.decline_reason,
      createdAt: s.created_at.toISOString(),
      respondedAt: iso(s.responded_at),
    })),
    rating: d.score ? { score: d.score, comment: d.comment, createdAt: d.rated_at!.toISOString() } : null,
  };
}

// ── Ratings ─────────────────────────────────────────────────────────────────

export async function insertRating(db: Db, donationId: string, donorId: string, score: number, comment: string | null): Promise<boolean> {
  const rows = await db.query(
    `INSERT INTO ratings (donation_id, donor_id, score, comment) VALUES ($1, $2, $3, $4)
     ON CONFLICT (donation_id) DO NOTHING RETURNING id`,
    [donationId, donorId, score, comment],
  );
  return rows.length > 0;
}

// ── NGO pickups (today and upcoming) ────────────────────────────────────────

export interface PickupRow {
  donationId: string;
  status: 'SCHEDULED' | 'COLLECTED';
  donorName: string;
  phone: string | null;
  address: { line1: string; landmark: string | null; city: string; pincode: string } | null;
  itemCount: number;
  categories: string[];
  scheduledStart: string;
  scheduledEnd: string;
  collectedAt: string | null;
  overdue: boolean;
}

/** SCHEDULED pickups by slot (overdue first), then COLLECTED ones awaiting distribution. */
export async function pickupsForOrg(db: Db, orgId: string): Promise<PickupRow[]> {
  const rows = await db.query<{
    id: string;
    status: PickupRow['status'];
    donor_name: string;
    phone: string | null;
    line1: string | null;
    landmark: string | null;
    city: string | null;
    pincode: string | null;
    item_count: number;
    categories: string[];
    scheduled_start: Date;
    scheduled_end: Date;
    collected_at: Date | null;
    overdue: boolean;
  }>(
    `SELECT d.id, d.status, u.name AS donor_name, u.phone, a.line1, a.landmark, a.city, a.pincode,
            COALESCE((SELECT sum(quantity) FROM donation_items WHERE donation_id = d.id), 0)::int AS item_count,
            ARRAY(SELECT DISTINCT c.name FROM donation_items di JOIN categories c ON c.id = di.category_id
                   WHERE di.donation_id = d.id ORDER BY c.name) AS categories,
            d.scheduled_start, d.scheduled_end, d.collected_at,
            (d.status = 'SCHEDULED' AND d.scheduled_end < now()) AS overdue
       FROM donations d
       JOIN users u ON u.id = d.donor_id
       LEFT JOIN addresses a ON a.id = d.pickup_address_id
      WHERE d.org_id = $1 AND d.status IN ('SCHEDULED', 'COLLECTED')
      ORDER BY (d.status = 'COLLECTED'), d.scheduled_start
      LIMIT 200`,
    [orgId],
  );
  return Promise.all(rows.map(async (r) => ({
    donationId: r.id,
    status: r.status,
    donorName: r.donor_name,
    phone: r.status === 'SCHEDULED' ? await decryptField(r.phone) : null,
    address:
      r.line1 && r.status === 'SCHEDULED'
        ? { line1: (await decryptField(r.line1))!, landmark: await decryptField(r.landmark), city: r.city!, pincode: r.pincode! }
        : null,
    itemCount: r.item_count,
    categories: r.categories,
    scheduledStart: r.scheduled_start.toISOString(),
    scheduledEnd: r.scheduled_end.toISOString(),
    collectedAt: iso(r.collected_at),
    overdue: r.overdue,
  })));
}

// ── History ─────────────────────────────────────────────────────────────────

export interface HistoryRow {
  id: string;
  status: DonationStatus | 'DISPUTED';
  itemCount: number;
  itemsSummary: string;
  /** Organization (donor view) or donor first name (NGO view). */
  counterpart: string | null;
  city: string | null;
  createdAt: string;
  requestedAt: string | null;
  scheduledStart: string | null;
  collectedAt: string | null;
  distributedAt: string | null;
  beneficiariesHelped: number | null;
  rating: number | null;
}

const SORTS: Record<HistoryQuery['sort'], string> = {
  newest: 'created_at DESC, id',
  oldest: 'created_at ASC, id',
  updated: 'updated_at DESC, id',
  pickup: 'scheduled_start DESC NULLS LAST, id',
};

/**
 * One query shape for both histories. The CTE `h` exposes one row per
 * donation as seen by the viewer; filters and sorting then run on it.
 *  - donor: every donation of theirs.
 *  - ngo:   every donation that was sent to them; the status is the donation's
 *           own while it is still theirs, otherwise how THEIR request ended.
 */
function historySql(viewer: 'donor' | 'ngo', q: HistoryQuery, params: unknown[]) {
  const base =
    viewer === 'donor'
      ? `SELECT d.id, d.status, d.created_at, d.updated_at, d.scheduled_start, d.collected_at, d.distributed_at,
                d.beneficiaries_helped, o.name AS counterpart, a.city,
                (SELECT min(created_at) FROM collection_requests WHERE donation_id = d.id) AS requested_at
           FROM donations d
           LEFT JOIN organizations o ON o.id = d.org_id
           LEFT JOIN addresses a ON a.id = d.pickup_address_id
          WHERE d.donor_id = $1`
      : `SELECT d.id,
                CASE WHEN d.org_id = cr.org_id AND cr.status IN ('pending', 'accepted') THEN d.status
                     WHEN cr.status = 'rejected' THEN 'REJECTED' WHEN cr.status = 'expired' THEN 'EXPIRED'
                     WHEN cr.status = 'cancelled' THEN 'CANCELLED' ELSE d.status END AS status,
                cr.created_at, GREATEST(d.updated_at, cr.created_at) AS updated_at,
                CASE WHEN cr.status = 'accepted' THEN d.scheduled_start END AS scheduled_start,
                CASE WHEN cr.status = 'accepted' THEN d.collected_at END AS collected_at,
                CASE WHEN cr.status = 'accepted' THEN d.distributed_at END AS distributed_at,
                CASE WHEN cr.status = 'accepted' THEN d.beneficiaries_helped END AS beneficiaries_helped,
                split_part(trim(u.name), ' ', 1) AS counterpart, a.city, cr.created_at AS requested_at
           FROM collection_requests cr
           JOIN donations d ON d.id = cr.donation_id
           JOIN users u ON u.id = d.donor_id
           LEFT JOIN addresses a ON a.id = d.pickup_address_id
          WHERE cr.org_id = $1`;

  const where: string[] = [];
  const add = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (q.status?.length) where.push(`h.status = ANY(${add(q.status)}::text[])`);
  // Dates are calendar days in India time.
  if (q.from) where.push(`h.created_at >= (${add(q.from)}::date)::timestamp AT TIME ZONE 'Asia/Kolkata'`);
  if (q.to) where.push(`h.created_at < ((${add(q.to)}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`);
  if (q.category) {
    const p = add(q.category);
    where.push(`EXISTS (SELECT 1 FROM donation_items di JOIN categories c ON c.id = di.category_id
                        WHERE di.donation_id = h.id AND (c.id = ${p} OR c.parent_id = ${p}))`);
  }
  if (q.search) {
    const p = add(likePattern(q.search));
    where.push(`(h.counterpart ILIKE ${p} OR h.city ILIKE ${p}
                 OR EXISTS (SELECT 1 FROM donation_items di JOIN categories c ON c.id = di.category_id
                             WHERE di.donation_id = h.id AND (c.name ILIKE ${p} OR di.notes ILIKE ${p})))`);
  }
  return { cte: `WITH h AS (${base})`, where: where.length ? `WHERE ${where.join(' AND ')}` : '' };
}

const SELECT_ROW = `h.id, h.status, h.created_at, h.requested_at, h.scheduled_start, h.collected_at, h.distributed_at,
       h.beneficiaries_helped, h.counterpart, h.city,
       COALESCE((SELECT sum(quantity) FROM donation_items WHERE donation_id = h.id), 0)::int AS item_count,
       COALESCE((SELECT string_agg(c.name || ' × ' || di.quantity, ', ' ORDER BY c.name)
                   FROM donation_items di JOIN categories c ON c.id = di.category_id WHERE di.donation_id = h.id), '') AS items_summary,
       (SELECT score FROM ratings WHERE donation_id = h.id) AS rating`;

interface HistoryDbRow {
  id: string;
  status: HistoryRow['status'];
  created_at: Date;
  requested_at: Date | null;
  scheduled_start: Date | null;
  collected_at: Date | null;
  distributed_at: Date | null;
  beneficiaries_helped: number | null;
  counterpart: string | null;
  city: string | null;
  item_count: number;
  items_summary: string;
  rating: number | null;
}

const toHistory = (r: HistoryDbRow): HistoryRow => ({
  id: r.id,
  status: r.status,
  itemCount: r.item_count,
  itemsSummary: r.items_summary,
  counterpart: r.counterpart,
  city: r.city,
  createdAt: r.created_at.toISOString(),
  requestedAt: iso(r.requested_at),
  scheduledStart: iso(r.scheduled_start),
  collectedAt: iso(r.collected_at),
  distributedAt: iso(r.distributed_at),
  beneficiariesHelped: r.beneficiaries_helped,
  rating: r.rating,
});

export async function history(
  db: Db,
  viewer: 'donor' | 'ngo',
  ownerId: string,
  q: HistoryQuery,
  opts: { all?: boolean } = {},
): Promise<{ items: HistoryRow[]; total: number }> {
  const params: unknown[] = [ownerId];
  const { cte, where } = historySql(viewer, q, params);
  const total = (await db.query<{ n: number }>(`${cte} SELECT count(*)::int AS n FROM h ${where}`, params))[0]!.n;
  // Bound parameters (not interpolated), even though zod already made them integers.
  const pageParams = opts.all ? [5000, 0] : [q.pageSize, (q.page - 1) * q.pageSize];
  const paging = `LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  // SORTS[q.sort] maps a zod enum to a fixed column name, never raw input.
  const rows = await db.query<HistoryDbRow>(`${cte} SELECT ${SELECT_ROW} FROM h ${where} ORDER BY h.${SORTS[q.sort]} ${paging}`, [
    ...params,
    ...pageParams,
  ]);
  return { items: rows.map(toHistory), total };
}
