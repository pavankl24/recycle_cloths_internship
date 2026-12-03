import type { DonationInput, NgoListQuery, RequestTab } from '../schemas/donations';
import type { DonationStatus } from '../services/donationStateMachine';
import type { Address } from './addresses.repo';
import { decryptField, decryptNumber } from '../lib/fieldCrypto';
import { toAddress } from './addresses.repo';
import type { Db } from './client';
import type { OrgType } from './organizations.repo';

/**
 * Donation data access. Status columns are NEVER written here; only the
 * state machine (services/donationStateMachine.ts) changes them.
 */

export type ItemCondition = 'new' | 'like_new' | 'good' | 'fair';

export interface DonationItem {
  id: string;
  categoryId: number;
  categoryName: string;
  parentName: string | null;
  quantity: number;
  condition: ItemCondition;
  notes: string | null;
}

export interface OrgSummary {
  id: string;
  name: string;
  type: OrgType;
  city: string;
}

export interface DonationListItem {
  id: string;
  status: DonationStatus;
  statusReason: string | null;
  itemCount: number;
  categories: string[];
  pickupCity: string | null;
  organization: OrgSummary | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
}

export interface HistoryEntry {
  id: number;
  fromStatus: DonationStatus | null;
  toStatus: DonationStatus;
  reason: string | null;
  createdAt: string;
  actor: 'donor' | 'ngo' | 'admin' | 'system';
  /** Organization name for NGO actions; null for the donor and the system. */
  actorName: string | null;
}

export interface RequestEntry {
  id: string;
  organization: { id: string; name: string };
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'expired';
  note: string | null;
  rejectionReason: string | null;
  createdAt: string;
  respondedAt: string | null;
}

export interface DonationDetail {
  id: string;
  status: DonationStatus;
  statusReason: string | null;
  preferredNote: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  respondedAt: string | null;
  items: DonationItem[];
  pickupAddress: Address | null;
  organization: (OrgSummary & { serviceCities: string[]; description: string | null; website: string | null }) | null;
  history: HistoryEntry[];
  requests: RequestEntry[];
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

const ITEMS_JSON = `COALESCE((
    SELECT json_agg(json_build_object(
             'id', di.id, 'categoryId', di.category_id, 'categoryName', c.name, 'parentName', p.name,
             'quantity', di.quantity, 'condition', di.condition, 'notes', di.notes)
           ORDER BY p.name NULLS FIRST, c.name, di.condition)
      FROM donation_items di
      JOIN categories c ON c.id = di.category_id
      LEFT JOIN categories p ON p.id = c.parent_id
     WHERE di.donation_id = d.id), '[]'::json)`;

const ITEM_COUNT = `COALESCE((SELECT sum(quantity) FROM donation_items WHERE donation_id = d.id), 0)::int`;
const CATEGORY_NAMES = `ARRAY(SELECT DISTINCT c.name FROM donation_items di JOIN categories c ON c.id = di.category_id
                               WHERE di.donation_id = d.id ORDER BY c.name)`;

// ── Drafts (donor) ──────────────────────────────────────────────────────────

export async function insertDraft(db: Db, donorId: string, input: DonationInput): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `INSERT INTO donations (donor_id, pickup_address_id, preferred_note) VALUES ($1, $2, $3) RETURNING id`,
    [donorId, input.pickupAddressId ?? null, input.preferredNote],
  );
  const id = rows[0]!.id;
  // Creation is the first timeline entry (not a transition: nothing existed before).
  await db.query(`INSERT INTO status_history (donation_id, from_status, to_status, changed_by) VALUES ($1, NULL, 'DRAFT', $2)`, [
    id,
    donorId,
  ]);
  return id;
}

export async function updateDraft(db: Db, id: string, input: DonationInput): Promise<void> {
  await db.query(
    `UPDATE donations SET pickup_address_id = $2, preferred_note = $3, updated_at = now() WHERE id = $1 AND status = 'DRAFT'`,
    [id, input.pickupAddressId ?? null, input.preferredNote],
  );
}

export async function replaceItems(db: Db, donationId: string, items: DonationInput['items']): Promise<void> {
  await db.query('DELETE FROM donation_items WHERE donation_id = $1', [donationId]);
  await db.query(
    `INSERT INTO donation_items (donation_id, category_id, quantity, condition, notes)
     SELECT $1, * FROM unnest($2::int[], $3::int[], $4::text[], $5::text[])`,
    [donationId, items.map((i) => i.categoryId), items.map((i) => i.quantity), items.map((i) => i.condition), items.map((i) => i.notes)],
  );
}

/** Locks one of the donor's donations; null if it does not exist or is not theirs. */
export async function lockOwned(db: Db, donorId: string, id: string): Promise<{ status: DonationStatus } | null> {
  const rows = await db.query<{ status: DonationStatus }>(
    'SELECT status FROM donations WHERE id = $1 AND donor_id = $2 FOR UPDATE',
    [id, donorId],
  );
  return rows[0] ?? null;
}

export async function deleteDraft(db: Db, id: string): Promise<void> {
  await db.query(`DELETE FROM donations WHERE id = $1 AND status = 'DRAFT'`, [id]);
}

/** Which of the given category ids are active. */
export async function activeCategoryIds(db: Db, ids: number[]): Promise<Set<number>> {
  const rows = await db.query<{ id: number }>('SELECT id FROM categories WHERE id = ANY($1::int[]) AND active', [ids]);
  return new Set(rows.map((r) => r.id));
}

// ── Donor reads ─────────────────────────────────────────────────────────────

interface ListRow {
  id: string;
  status: DonationStatus;
  status_reason: string | null;
  item_count: number;
  categories: string[];
  pickup_city: string | null;
  org_id: string | null;
  org_name: string | null;
  org_type: OrgType | null;
  org_city: string | null;
  created_at: Date;
  updated_at: Date;
  expires_at: Date | null;
}

export async function listForDonor(
  db: Db,
  donorId: string,
  q: { status?: DonationStatus; page: number; pageSize: number },
): Promise<{ items: DonationListItem[]; total: number; counts: Record<string, number> }> {
  const countRows = await db.query<{ status: DonationStatus; n: number }>(
    'SELECT status, count(*)::int AS n FROM donations WHERE donor_id = $1 GROUP BY status',
    [donorId],
  );
  const counts: Record<string, number> = {};
  for (const r of countRows) counts[r.status] = r.n;
  const total = q.status ? counts[q.status] ?? 0 : countRows.reduce((s, r) => s + r.n, 0);

  const rows = await db.query<ListRow>(
    `SELECT d.id, d.status, d.status_reason, ${ITEM_COUNT} AS item_count, ${CATEGORY_NAMES} AS categories,
            a.city AS pickup_city, o.id AS org_id, o.name AS org_name, o.type AS org_type, o.city AS org_city,
            d.created_at, d.updated_at, d.expires_at
       FROM donations d
       LEFT JOIN addresses a ON a.id = d.pickup_address_id
       LEFT JOIN organizations o ON o.id = d.org_id
      WHERE d.donor_id = $1 AND ($2::text IS NULL OR d.status = $2)
      ORDER BY d.updated_at DESC, d.id
      LIMIT $3 OFFSET $4`,
    [donorId, q.status ?? null, q.pageSize, (q.page - 1) * q.pageSize],
  );
  return {
    items: rows.map((r) => ({
      id: r.id,
      status: r.status,
      statusReason: r.status_reason,
      itemCount: r.item_count,
      categories: r.categories,
      pickupCity: r.pickup_city,
      organization: r.org_id ? { id: r.org_id, name: r.org_name!, type: r.org_type!, city: r.org_city! } : null,
      createdAt: r.created_at.toISOString(),
      updatedAt: r.updated_at.toISOString(),
      expiresAt: iso(r.expires_at),
    })),
    total,
    counts,
  };
}

interface DetailRow {
  id: string;
  status: DonationStatus;
  status_reason: string | null;
  preferred_note: string | null;
  created_at: Date;
  updated_at: Date;
  expires_at: Date | null;
  responded_at: Date | null;
  items: DonationItem[];
  pickup_address_id: string | null;
  org_id: string | null;
}

export async function findForDonor(db: Db, donorId: string, id: string): Promise<DonationDetail | null> {
  const row = (
    await db.query<DetailRow>(
      `SELECT d.id, d.status, d.status_reason, d.preferred_note, d.created_at, d.updated_at, d.expires_at,
              d.responded_at, ${ITEMS_JSON} AS items, d.pickup_address_id, d.org_id
         FROM donations d WHERE d.id = $1 AND d.donor_id = $2`,
      [id, donorId],
    )
  )[0];
  if (!row) return null;

  // Sequential on purpose: one pg client runs one query at a time.
  const address = row.pickup_address_id
    ? await db.query<Parameters<typeof toAddress>[0]>(
        `SELECT id, label, line1, landmark, city, pincode, lat, lng, is_default, created_at, updated_at
           FROM addresses WHERE id = $1 AND user_id = $2`,
        [row.pickup_address_id, donorId],
      )
    : [];
  const org = row.org_id
    ? // Public fields only: no phone, registration number, documents or street address.
      await db.query<{ id: string; name: string; type: OrgType; city: string; service_cities: string[]; description: string | null; website: string | null }>(
        'SELECT id, name, type, city, service_cities, description, website FROM organizations WHERE id = $1',
        [row.org_id],
      )
    : [];
  const history = await historyFor(db, id);
  const requests = await db.query<{
      id: string;
      org_id: string;
      org_name: string;
      status: RequestEntry['status'];
      response_note: string | null;
      rejection_reason: string | null;
      created_at: Date;
      responded_at: Date | null;
    }>(
      `SELECT cr.id, cr.org_id, o.name AS org_name, cr.status, cr.response_note, cr.rejection_reason, cr.created_at, cr.responded_at
         FROM collection_requests cr JOIN organizations o ON o.id = cr.org_id
        WHERE cr.donation_id = $1 ORDER BY cr.created_at`,
    [id],
  );

  const o = org[0];
  return {
    id: row.id,
    status: row.status,
    statusReason: row.status_reason,
    preferredNote: row.preferred_note,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    expiresAt: iso(row.expires_at),
    respondedAt: iso(row.responded_at),
    items: row.items,
    pickupAddress: address[0] ? await toAddress(address[0]) : null,
    organization: o
      ? { id: o.id, name: o.name, type: o.type, city: o.city, serviceCities: o.service_cities, description: o.description, website: o.website }
      : null,
    history,
    requests: requests.map((r) => ({
      id: r.id,
      organization: { id: r.org_id, name: r.org_name },
      status: r.status,
      note: r.response_note,
      rejectionReason: r.rejection_reason,
      createdAt: r.created_at.toISOString(),
      respondedAt: iso(r.responded_at),
    })),
  };
}

export async function historyFor(db: Db, donationId: string): Promise<HistoryEntry[]> {
  const rows = await db.query<{
    id: string;
    from_status: DonationStatus | null;
    to_status: DonationStatus;
    reason: string | null;
    created_at: Date;
    role: 'donor' | 'ngo' | 'admin' | null;
    org_name: string | null;
  }>(
    `SELECT h.id, h.from_status, h.to_status, h.reason, h.created_at, u.role, o.name AS org_name
       FROM status_history h
       LEFT JOIN users u ON u.id = h.changed_by
       LEFT JOIN organizations o ON o.user_id = u.id AND u.role = 'ngo'
      WHERE h.donation_id = $1
      ORDER BY h.created_at, h.id`,
    [donationId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    fromStatus: r.from_status,
    toStatus: r.to_status,
    reason: r.reason,
    createdAt: r.created_at.toISOString(),
    actor: r.role ?? 'system',
    actorName: r.org_name,
  }));
}

// ── NGO inbox ───────────────────────────────────────────────────────────────

export interface NgoRequestListItem {
  donationId: string;
  requestStatus: RequestTab;
  donorFirstName: string;
  area: { city: string; pincode: string } | null;
  itemCount: number;
  categories: string[];
  requestedAt: string;
  respondedAt: string | null;
  /** Response deadline; only while the request is pending. */
  expiresAt: string | null;
}

const FIRST_NAME = `split_part(trim(u.name), ' ', 1)`;

export async function inboxForOrg(
  db: Db,
  orgId: string,
  q: NgoListQuery,
): Promise<{ items: NgoRequestListItem[]; total: number; counts: Record<RequestTab, number> }> {
  const countRows = await db.query<{ status: RequestTab; n: number }>(
    'SELECT status, count(*)::int AS n FROM collection_requests WHERE org_id = $1 GROUP BY status',
    [orgId],
  );
  const counts = { pending: 0, accepted: 0, rejected: 0, expired: 0, cancelled: 0 } as Record<RequestTab, number>;
  for (const r of countRows) counts[r.status] = r.n;

  const rows = await db.query<{
    donation_id: string;
    status: RequestTab;
    first_name: string;
    city: string | null;
    pincode: string | null;
    item_count: number;
    categories: string[];
    created_at: Date;
    responded_at: Date | null;
    expires_at: Date | null;
  }>(
    `SELECT d.id AS donation_id, cr.status, ${FIRST_NAME} AS first_name, a.city, a.pincode,
            ${ITEM_COUNT} AS item_count, ${CATEGORY_NAMES} AS categories,
            cr.created_at, cr.responded_at,
            CASE WHEN cr.status = 'pending' THEN d.expires_at END AS expires_at
       FROM collection_requests cr
       JOIN donations d ON d.id = cr.donation_id
       JOIN users u ON u.id = d.donor_id
       LEFT JOIN addresses a ON a.id = d.pickup_address_id
      WHERE cr.org_id = $1 AND cr.status = $2
      ORDER BY CASE WHEN cr.status = 'pending' THEN d.expires_at END ASC NULLS LAST, cr.created_at DESC
      LIMIT $3 OFFSET $4`,
    [orgId, q.status, q.pageSize, (q.page - 1) * q.pageSize],
  );
  return {
    items: rows.map((r) => ({
      donationId: r.donation_id,
      requestStatus: r.status,
      donorFirstName: r.first_name,
      area: r.city ? { city: r.city, pincode: r.pincode! } : null,
      itemCount: r.item_count,
      categories: r.categories,
      requestedAt: r.created_at.toISOString(),
      respondedAt: iso(r.responded_at),
      expiresAt: iso(r.expires_at),
    })),
    total: counts[q.status],
    counts,
  };
}

export interface NgoRequestDetail extends NgoRequestListItem {
  donationStatus: DonationStatus | null;
  items: DonationItem[];
  preferredNote: string | null;
  responseNote: string | null;
  rejectionReason: string | null;
  /** Full pickup details; only once this organization has accepted the donation. */
  contact: {
    donorName: string;
    phone: string | null;
    address: { line1: string; landmark: string | null; city: string; pincode: string; lat: number | null; lng: number | null } | null;
  } | null;
  /** Timeline entries from when this organization received the request. */
  history: HistoryEntry[];
}

export async function requestForOrg(db: Db, orgId: string, donationId: string): Promise<NgoRequestDetail | null> {
  const r = (
    await db.query<{
      donation_id: string;
      status: RequestTab;
      donation_status: DonationStatus;
      first_name: string;
      donor_name: string;
      phone: string | null;
      line1: string | null;
      landmark: string | null;
      city: string | null;
      pincode: string | null;
      lat: string | null;
      lng: string | null;
      item_count: number;
      categories: string[];
      items: DonationItem[];
      preferred_note: string | null;
      response_note: string | null;
      rejection_reason: string | null;
      created_at: Date;
      responded_at: Date | null;
      closed_at: Date | null;
      expires_at: Date | null;
    }>(
      `SELECT d.id AS donation_id, cr.status, d.status AS donation_status, ${FIRST_NAME} AS first_name,
              u.name AS donor_name, u.phone, a.line1, a.landmark, a.city, a.pincode, a.lat, a.lng,
              ${ITEM_COUNT} AS item_count, ${CATEGORY_NAMES} AS categories, ${ITEMS_JSON} AS items,
              d.preferred_note, cr.response_note, cr.rejection_reason, cr.created_at, cr.responded_at,
              CASE WHEN cr.status = 'pending' THEN d.expires_at END AS expires_at,
              -- When this organization's part ended (later requests to others stay hidden).
              (SELECT min(h.created_at) FROM status_history h
                WHERE h.donation_id = d.id AND h.created_at > cr.created_at
                  AND h.to_status IN ('REJECTED', 'EXPIRED', 'CANCELLED')) AS closed_at
         FROM collection_requests cr
         JOIN donations d ON d.id = cr.donation_id
         JOIN users u ON u.id = d.donor_id
         LEFT JOIN addresses a ON a.id = d.pickup_address_id
        WHERE cr.org_id = $1 AND cr.donation_id = $2
        ORDER BY cr.created_at DESC LIMIT 1`,
      [orgId, donationId],
    )
  )[0];
  if (!r) return null;

  // Full address and phone: only to the NGO that accepted, and only while the
  // pickup is still ahead or under way (hidden again once distributed or closed).
  const accepted = r.status === 'accepted' && ['ACCEPTED', 'SCHEDULED', 'COLLECTED'].includes(r.donation_status);
  const allHistory = await historyFor(db, donationId);
  // The REQUESTED entry is written in the same transaction as the request (same now()).
  const from = r.created_at.getTime();
  const until = r.closed_at ? r.closed_at.getTime() : Infinity;
  return {
    donationId: r.donation_id,
    requestStatus: r.status,
    // The donation's own status only while it is this organization's donation.
    donationStatus: r.status === 'accepted' ? r.donation_status : null,
    donorFirstName: r.first_name,
    area: r.city ? { city: r.city, pincode: r.pincode! } : null,
    itemCount: r.item_count,
    categories: r.categories,
    requestedAt: r.created_at.toISOString(),
    respondedAt: iso(r.responded_at),
    expiresAt: iso(r.expires_at),
    items: r.items,
    preferredNote: r.preferred_note,
    responseNote: r.response_note,
    rejectionReason: r.rejection_reason,
    contact: accepted
      ? {
          donorName: r.donor_name,
          phone: await decryptField(r.phone),
          address: r.line1
            ? {
                line1: (await decryptField(r.line1))!,
                landmark: await decryptField(r.landmark),
                city: r.city!,
                pincode: r.pincode!,
                lat: await decryptNumber(r.lat),
                lng: await decryptNumber(r.lng),
              }
            : null,
        }
      : null,
    // Only this organization's part of the story; other NGOs' names are never shown.
    history: allHistory
      .filter((h) => {
        const t = new Date(h.createdAt).getTime();
        return t >= from && t <= until && h.toStatus !== 'DRAFT';
      }),
  };
}

export async function orgIdForUser(db: Db, userId: string): Promise<string | null> {
  const rows = await db.query<{ id: string }>('SELECT id FROM organizations WHERE user_id = $1', [userId]);
  return rows[0]?.id ?? null;
}

// ── Suggestions ─────────────────────────────────────────────────────────────

export interface Suggestion {
  id: string;
  type: OrgType;
  name: string;
  description: string | null;
  city: string;
  serviceCities: string[];
  website: string | null;
  categories: { id: number; name: string; parentId: number | null }[];
  verifiedAt: string | null;
  homeCity: boolean;
  matchedCategories: string[];
  matchReason: string;
}

/**
 * Verified, active organizations that can take this donation: they serve the
 * pickup city and accept at least one of its categories. Ranked by
 * "based in the city" first, then by how many categories match.
 * Organizations this donation was already sent to are left out.
 */
export async function suggestOrgs(
  db: Db,
  donationId: string,
  city: string,
  filters: { type?: OrgType; category?: number },
): Promise<Suggestion[]> {
  const params: unknown[] = [donationId, city];
  const where = [
    `o.verification_status = 'verified'`,
    'NOT o.suspended',
    '(o.city = $2 OR $2 = ANY (o.service_cities))',
    'NOT EXISTS (SELECT 1 FROM collection_requests cr WHERE cr.donation_id = $1 AND cr.org_id = o.id)',
  ];
  if (filters.type) {
    params.push(filters.type);
    where.push(`o.type = $${params.length}`);
  }
  if (filters.category) {
    params.push(filters.category);
    const p = `$${params.length}`;
    where.push(`EXISTS (SELECT 1 FROM org_categories oc JOIN categories c ON c.id = oc.category_id
                         WHERE oc.org_id = o.id
                           AND (c.id = ${p} OR c.parent_id = ${p} OR c.id = (SELECT parent_id FROM categories WHERE id = ${p})))`);
  }

  const rows = await db.query<{
    id: string;
    type: OrgType;
    name: string;
    description: string | null;
    city: string;
    service_cities: string[];
    website: string | null;
    verified_at: Date | null;
    categories: Suggestion['categories'];
    home_city: boolean;
    matched: string[];
  }>(
    `SELECT o.id, o.type, o.name, o.description, o.city, o.service_cities, o.website, o.verified_at,
            COALESCE((SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'parentId', c.parent_id) ORDER BY c.name)
                        FROM org_categories oc JOIN categories c ON c.id = oc.category_id WHERE oc.org_id = o.id), '[]'::json) AS categories,
            (o.city = $2) AS home_city,
            ARRAY(SELECT DISTINCT c.name FROM donation_items di JOIN categories c ON c.id = di.category_id
                   WHERE di.donation_id = $1
                     AND EXISTS (SELECT 1 FROM org_categories oc JOIN categories occ ON occ.id = oc.category_id
                                  WHERE oc.org_id = o.id
                                    AND (oc.category_id = di.category_id OR occ.parent_id = di.category_id
                                         OR oc.category_id = c.parent_id))
                   ORDER BY c.name) AS matched
       FROM organizations o
      WHERE ${where.join(' AND ')}`,
    params,
  );

  return rows
    .filter((r) => r.matched.length > 0)
    .sort((a, b) => Number(b.home_city) - Number(a.home_city) || b.matched.length - a.matched.length || a.name.localeCompare(b.name))
    .slice(0, 30)
    .map((r) => {
      const shown = r.matched.slice(0, 3).join(', ') + (r.matched.length > 3 ? ` +${r.matched.length - 3} more` : '');
      return {
        id: r.id,
        type: r.type,
        name: r.name,
        description: r.description,
        city: r.city,
        serviceCities: r.service_cities,
        website: r.website,
        categories: r.categories,
        verifiedAt: iso(r.verified_at),
        homeCity: r.home_city,
        matchedCategories: r.matched,
        matchReason: `Accepts ${shown} · ${r.home_city ? 'Based in' : 'Serves'} ${city}`,
      };
    });
}
