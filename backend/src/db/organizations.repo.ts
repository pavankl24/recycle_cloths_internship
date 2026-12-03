import { decryptField, encryptField } from '../lib/fieldCrypto';
import { likePattern } from '../lib/validate';
import type { AdminListQuery, OrganizationInput, PublicListQuery } from '../schemas/organizations';
import type { Db } from './client';

/**
 * Organization data access.
 *
 * Two projections exist on purpose:
 *  - PrivateOrg: everything, for the owning NGO and for admins.
 *  - PublicOrg: safe fields only (no phone, registration number, document
 *    link, contact person or street address) for the public directory.
 * Public queries select only the public columns, so private data cannot leak
 * through a forgotten mapper.
 */

export type OrgType = 'ngo' | 'orphanage' | 'individual';
export type OrgStatus = 'pending' | 'verified' | 'rejected';
export interface CategoryRef {
  id: number;
  name: string;
  parentId: number | null;
}

export interface PrivateOrg {
  id: string;
  userId: string;
  type: OrgType;
  name: string;
  registrationNo: string | null;
  description: string | null;
  contactPerson: string | null;
  contactPhone: string | null;
  city: string;
  serviceCities: string[];
  website: string | null;
  documentUrl: string | null;
  address: { id: string; line1: string; landmark: string | null; city: string; pincode: string } | null;
  categories: CategoryRef[];
  verificationStatus: OrgStatus;
  rejectionReason: string | null;
  submittedAt: string | null;
  verifiedAt: string | null;
  suspended: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicOrg {
  id: string;
  type: OrgType;
  name: string;
  description: string | null;
  city: string;
  serviceCities: string[];
  website: string | null;
  categories: CategoryRef[];
  verifiedAt: string | null;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** Categories as a JSON array, ordered by name. */
const CATEGORIES_JSON = `COALESCE((
    SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'parentId', c.parent_id) ORDER BY c.name)
      FROM org_categories oc JOIN categories c ON c.id = oc.category_id
     WHERE oc.org_id = o.id), '[]'::json) AS categories`;

// ── Private projection ────────────────────────────────────────────────────

interface PrivateRow {
  id: string;
  user_id: string;
  type: OrgType;
  name: string;
  registration_no: string | null;
  description: string | null;
  contact_person: string | null;
  contact_phone: string | null;
  city: string;
  service_cities: string[];
  website: string | null;
  document_url: string | null;
  address_id: string | null;
  addr_line1: string | null;
  addr_landmark: string | null;
  addr_city: string | null;
  addr_pincode: string | null;
  categories: CategoryRef[];
  verification_status: OrgStatus;
  rejection_reason: string | null;
  submitted_at: Date | null;
  verified_at: Date | null;
  suspended: boolean;
  created_at: Date;
  updated_at: Date;
}

const PRIVATE_SELECT = `
  SELECT o.id, o.user_id, o.type, o.name, o.registration_no, o.description, o.contact_person,
         o.contact_phone, o.city, o.service_cities, o.website, o.document_url, o.address_id,
         a.line1 AS addr_line1, a.landmark AS addr_landmark, a.city AS addr_city, a.pincode AS addr_pincode,
         o.verification_status, o.rejection_reason, o.submitted_at, o.verified_at, o.suspended,
         o.created_at, o.updated_at, ${CATEGORIES_JSON}
    FROM organizations o
    LEFT JOIN addresses a ON a.id = o.address_id`;

/** contact_phone and the street address are encrypted at rest (lib/fieldCrypto). */
const toPrivate = async (r: PrivateRow): Promise<PrivateOrg> => ({
  id: r.id,
  userId: r.user_id,
  type: r.type,
  name: r.name,
  registrationNo: r.registration_no,
  description: r.description,
  contactPerson: r.contact_person,
  contactPhone: await decryptField(r.contact_phone),
  city: r.city,
  serviceCities: r.service_cities,
  website: r.website,
  documentUrl: r.document_url,
  address:
    r.address_id && r.addr_line1
      ? { id: r.address_id, line1: (await decryptField(r.addr_line1))!, landmark: await decryptField(r.addr_landmark), city: r.addr_city!, pincode: r.addr_pincode! }
      : null,
  categories: r.categories,
  verificationStatus: r.verification_status,
  rejectionReason: r.rejection_reason,
  submittedAt: iso(r.submitted_at),
  verifiedAt: iso(r.verified_at),
  suspended: r.suspended,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

/** `lock` adds FOR UPDATE on the organization row (use inside a transaction). */
export async function findByUserId(db: Db, userId: string, lock = false): Promise<PrivateOrg | null> {
  const rows = await db.query<PrivateRow>(`${PRIVATE_SELECT} WHERE o.user_id = $1${lock ? ' FOR UPDATE OF o' : ''}`, [userId]);
  return rows[0] ? await toPrivate(rows[0]) : null;
}

export async function findById(db: Db, id: string, lock = false): Promise<PrivateOrg | null> {
  const rows = await db.query<PrivateRow>(`${PRIVATE_SELECT} WHERE o.id = $1${lock ? ' FOR UPDATE OF o' : ''}`, [id]);
  return rows[0] ? await toPrivate(rows[0]) : null;
}

// ── Writes ────────────────────────────────────────────────────────────────

/** Creates or updates the organization's own address row (owned by the NGO user). */
export async function saveAddress(
  db: Db,
  userId: string,
  existingId: string | null,
  a: OrganizationInput['address'],
  city: string,
): Promise<string> {
  const line1 = await encryptField(a.line1);
  const landmark = await encryptField(a.landmark);
  if (existingId) {
    await db.query(
      `UPDATE addresses SET line1 = $3, landmark = $4, city = $5, pincode = $6, updated_at = now()
        WHERE id = $1 AND user_id = $2`,
      [existingId, userId, line1, landmark, city, a.pincode],
    );
    return existingId;
  }
  const rows = await db.query<{ id: string }>(
    `INSERT INTO addresses (user_id, label, line1, landmark, city, pincode)
     VALUES ($1, 'Work', $2, $3, $4, $5) RETURNING id`,
    [userId, line1, landmark, city, a.pincode],
  );
  return rows[0]!.id;
}

export async function insert(db: Db, userId: string, o: OrganizationInput, addressId: string): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `INSERT INTO organizations
       (user_id, type, name, registration_no, city, description, contact_person, contact_phone,
        address_id, service_cities, website, document_url, verification_status, submitted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'pending', now())
     RETURNING id`,
    [userId, o.type, o.name, o.registrationNo, o.city, o.description, o.contactPerson, await encryptField(o.contactPhone),
     addressId, o.serviceCities, o.website, o.documentUrl],
  );
  return rows[0]!.id;
}

/** Updates the editable profile fields; status columns are changed separately. */
export async function updateDetails(db: Db, id: string, o: OrganizationInput, addressId: string): Promise<void> {
  await db.query(
    `UPDATE organizations
        SET type = $2, name = $3, registration_no = $4, city = $5, description = $6, contact_person = $7,
            contact_phone = $8, address_id = $9, service_cities = $10, website = $11, document_url = $12,
            updated_at = now()
      WHERE id = $1`,
    [id, o.type, o.name, o.registrationNo, o.city, o.description, o.contactPerson, await encryptField(o.contactPhone),
     addressId, o.serviceCities, o.website, o.documentUrl],
  );
}

export interface StatusPatch {
  status: OrgStatus;
  rejectionReason: string | null;
  verifiedBy: string | null;
  /** true → now(), false → NULL */
  reviewed: boolean;
  /** true → submitted_at = now() (a fresh submission for review) */
  resubmitted?: boolean;
}

export async function setStatus(db: Db, id: string, p: StatusPatch): Promise<void> {
  await db.query(
    `UPDATE organizations
        SET verification_status = $2, rejection_reason = $3, verified_by = $4,
            verified_at = CASE WHEN $5 THEN now() ELSE NULL END,
            submitted_at = CASE WHEN $6 THEN now() ELSE submitted_at END,
            updated_at = now()
      WHERE id = $1`,
    [id, p.status, p.rejectionReason, p.verifiedBy, p.reviewed, p.resubmitted ?? false],
  );
}

export async function replaceCategories(db: Db, orgId: string, categoryIds: number[]): Promise<void> {
  await db.query('DELETE FROM org_categories WHERE org_id = $1', [orgId]);
  await db.query(
    'INSERT INTO org_categories (org_id, category_id) SELECT $1, unnest($2::int[])',
    [orgId, categoryIds],
  );
}

/** Returns which of the given ids are existing, active categories. */
export async function existingCategoryIds(db: Db, ids: number[]): Promise<Set<number>> {
  const rows = await db.query<{ id: number }>('SELECT id FROM categories WHERE id = ANY($1::int[]) AND active', [ids]);
  return new Set(rows.map((r) => r.id));
}

// ── Public directory ──────────────────────────────────────────────────────

interface PublicRow {
  id: string;
  type: OrgType;
  name: string;
  description: string | null;
  city: string;
  service_cities: string[];
  website: string | null;
  categories: CategoryRef[];
  verified_at: Date | null;
}

const PUBLIC_COLUMNS = `o.id, o.type, o.name, o.description, o.city, o.service_cities, o.website, o.verified_at, ${CATEGORIES_JSON}`;

const toPublic = (r: PublicRow): PublicOrg => ({
  id: r.id,
  type: r.type,
  name: r.name,
  description: r.description,
  city: r.city,
  serviceCities: r.service_cities,
  website: r.website,
  categories: r.categories,
  verifiedAt: iso(r.verified_at),
});

/** Only verified, non-suspended organizations are ever public. */
const PUBLIC_VISIBLE = `o.verification_status = 'verified' AND NOT o.suspended`;

/** Builds WHERE fragments shared by the public and admin lists. */
function filters(
  q: { city?: string; type?: OrgType; search?: string; category?: number },
  params: unknown[],
  searchColumns = ['o.name', 'o.description'],
) {
  const where: string[] = [];
  const add = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (q.city) {
    const p = add(q.city);
    where.push(`(o.city = ${p} OR ${p} = ANY(o.service_cities))`);
  }
  if (q.type) where.push(`o.type = ${add(q.type)}`);
  if (q.search) {
    const p = add(likePattern(q.search));
    where.push(`(${searchColumns.map((col) => `${col} ILIKE ${p}`).join(' OR ')})`);
  }
  if (q.category) {
    // Match the category itself, its children (filter "Clothes" finds "Kids")
    // and its parent (an org accepting all "Clothes" also accepts "Kids").
    const p = add(q.category);
    where.push(`EXISTS (
      SELECT 1 FROM org_categories oc JOIN categories c ON c.id = oc.category_id
       WHERE oc.org_id = o.id
         AND (c.id = ${p} OR c.parent_id = ${p} OR c.id = (SELECT parent_id FROM categories WHERE id = ${p})))`);
  }
  return where;
}

export async function listPublic(db: Db, q: PublicListQuery): Promise<{ items: PublicOrg[]; total: number }> {
  const params: unknown[] = [];
  const where = [PUBLIC_VISIBLE, ...filters(q, params)].join(' AND ');
  const total = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM organizations o WHERE ${where}`, params))[0]!.n;
  params.push(q.pageSize, (q.page - 1) * q.pageSize);
  const rows = await db.query<PublicRow>(
    `SELECT ${PUBLIC_COLUMNS} FROM organizations o WHERE ${where}
      ORDER BY o.name LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return { items: rows.map(toPublic), total };
}

export async function findPublicById(db: Db, id: string): Promise<PublicOrg | null> {
  const rows = await db.query<PublicRow>(
    `SELECT ${PUBLIC_COLUMNS} FROM organizations o WHERE o.id = $1 AND ${PUBLIC_VISIBLE}`,
    [id],
  );
  return rows[0] ? toPublic(rows[0]) : null;
}

// ── Admin queue ───────────────────────────────────────────────────────────

export interface AdminListItem {
  id: string;
  type: OrgType;
  name: string;
  city: string;
  registrationNo: string | null;
  contactPerson: string | null;
  accountEmail: string;
  verificationStatus: OrgStatus;
  rejectionReason: string | null;
  submittedAt: string | null;
  verifiedAt: string | null;
  suspended: boolean;
}

interface AdminRow {
  id: string;
  type: OrgType;
  name: string;
  city: string;
  registration_no: string | null;
  contact_person: string | null;
  account_email: string;
  verification_status: OrgStatus;
  rejection_reason: string | null;
  submitted_at: Date | null;
  verified_at: Date | null;
  suspended: boolean;
}

export async function adminList(
  db: Db,
  q: AdminListQuery,
): Promise<{ items: AdminListItem[]; total: number; counts: Record<OrgStatus, number> }> {
  const params: unknown[] = [];
  // Admins may also search by registration number, contact person and account email.
  const base = filters(q, params, ['o.name', 'o.description', 'o.registration_no', 'o.contact_person', 'u.email']);
  const baseWhere = base.length ? base.join(' AND ') : 'TRUE';

  // Tab counts ignore the status filter but respect search/city/type.
  const countRows = await db.query<{ status: OrgStatus; n: number }>(
    `SELECT o.verification_status AS status, count(*)::int AS n
       FROM organizations o JOIN users u ON u.id = o.user_id
      WHERE ${baseWhere} GROUP BY o.verification_status`,
    params,
  );
  const counts: Record<OrgStatus, number> = { pending: 0, verified: 0, rejected: 0 };
  for (const r of countRows) counts[r.status] = r.n;

  const listParams = [...params, q.status, q.pageSize, (q.page - 1) * q.pageSize];
  const n = listParams.length;
  // Pending is a FIFO queue (oldest first); other tabs show the latest decisions first.
  const order = q.status === 'pending' ? 'o.submitted_at ASC NULLS LAST, o.created_at ASC' : 'o.updated_at DESC';
  const rows = await db.query<AdminRow>(
    `SELECT o.id, o.type, o.name, o.city, o.registration_no, o.contact_person, u.email AS account_email,
            o.verification_status, o.rejection_reason, o.submitted_at, o.verified_at, o.suspended
       FROM organizations o JOIN users u ON u.id = o.user_id
      WHERE ${baseWhere} AND o.verification_status = $${n - 2}
      ORDER BY ${order} LIMIT $${n - 1} OFFSET $${n}`,
    listParams,
  );
  return {
    items: rows.map((r) => ({
      id: r.id,
      type: r.type,
      name: r.name,
      city: r.city,
      registrationNo: r.registration_no,
      contactPerson: r.contact_person,
      accountEmail: r.account_email,
      verificationStatus: r.verification_status,
      rejectionReason: r.rejection_reason,
      submittedAt: iso(r.submitted_at),
      verifiedAt: iso(r.verified_at),
      suspended: r.suspended,
    })),
    total: counts[q.status],
    counts,
  };
}

export interface AccountInfo {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: string;
}

export async function accountForOrg(db: Db, orgId: string): Promise<AccountInfo | null> {
  const rows = await db.query<{ id: string; name: string; email: string; phone: string | null; created_at: Date }>(
    `SELECT u.id, u.name, u.email, u.phone, u.created_at
       FROM organizations o JOIN users u ON u.id = o.user_id WHERE o.id = $1`,
    [orgId],
  );
  const r = rows[0];
  return r ? { id: r.id, name: r.name, email: r.email, phone: await decryptField(r.phone), createdAt: r.created_at.toISOString() } : null;
}

// ── Verification log ──────────────────────────────────────────────────────

export type Decision = 'approve' | 'reject' | 'revoke' | 'reopen';

export interface LogEntry {
  id: number;
  decision: Decision;
  reason: string | null;
  createdAt: string;
  admin: { id: string; name: string } | null;
}

export async function logDecision(
  db: Db,
  e: { orgId: string; adminId: string | null; decision: Decision; reason: string | null },
): Promise<void> {
  await db.query(
    'INSERT INTO verification_log (org_id, admin_id, decision, reason) VALUES ($1, $2, $3, $4)',
    [e.orgId, e.adminId, e.decision, e.reason],
  );
}

export async function history(db: Db, orgId: string): Promise<LogEntry[]> {
  const rows = await db.query<{
    id: string;
    decision: Decision;
    reason: string | null;
    created_at: Date;
    admin_id: string | null;
    admin_name: string | null;
  }>(
    `SELECT l.id, l.decision, l.reason, l.created_at, u.id AS admin_id, u.name AS admin_name
       FROM verification_log l LEFT JOIN users u ON u.id = l.admin_id
      WHERE l.org_id = $1 ORDER BY l.created_at DESC, l.id DESC`,
    [orgId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    decision: r.decision,
    reason: r.reason,
    createdAt: r.created_at.toISOString(),
    admin: r.admin_id ? { id: r.admin_id, name: r.admin_name! } : null,
  }));
}
