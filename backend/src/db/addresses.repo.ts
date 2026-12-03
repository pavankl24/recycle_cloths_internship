import { decryptField, decryptNumber, encryptField, encryptNumber } from '../lib/fieldCrypto';
import type { AddressInput } from '../schemas/addresses';
import type { Db } from './client';

/**
 * Address book data access. Every query is scoped by user_id so a caller can
 * never read or change someone else's address, even with a guessed id.
 * Archived rows (kept only because finished donations reference them) are
 * invisible to all of these functions.
 */

export interface Address {
  id: string;
  label: 'Home' | 'Work' | 'Other';
  line1: string;
  landmark: string | null;
  city: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

interface AddressRow {
  id: string;
  label: Address['label'];
  line1: string;
  landmark: string | null;
  city: string;
  pincode: string;
  lat: string | null; // encrypted text (legacy rows: plain number text)
  lng: string | null;
  is_default: boolean;
  created_at: Date;
  updated_at: Date;
}

const COLUMNS = 'id, label, line1, landmark, city, pincode, lat, lng, is_default, created_at, updated_at';

/**
 * line1, landmark, lat and lng are encrypted at rest (lib/fieldCrypto);
 * label, city and pincode stay plain for filtering and KPIs.
 */
export const toAddress = async (r: AddressRow): Promise<Address> => ({
  id: r.id,
  label: r.label,
  line1: (await decryptField(r.line1))!,
  landmark: await decryptField(r.landmark),
  city: r.city,
  pincode: r.pincode,
  lat: await decryptNumber(r.lat),
  lng: await decryptNumber(r.lng),
  isDefault: r.is_default,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

/** Donation statuses during which the pickup address is still needed. */
export const ACTIVE_DONATION_STATUSES = ['DRAFT', 'REQUESTED', 'ACCEPTED', 'SCHEDULED', 'DISPUTED'];

export async function listByUser(db: Db, userId: string): Promise<Address[]> {
  const rows = await db.query<AddressRow>(
    `SELECT ${COLUMNS} FROM addresses
      WHERE user_id = $1 AND archived_at IS NULL
      ORDER BY is_default DESC, created_at DESC`,
    [userId],
  );
  return Promise.all(rows.map(toAddress));
}

export async function findOwned(db: Db, userId: string, id: string): Promise<Address | null> {
  const rows = await db.query<AddressRow>(
    `SELECT ${COLUMNS} FROM addresses WHERE id = $1 AND user_id = $2 AND archived_at IS NULL`,
    [id, userId],
  );
  return rows[0] ? await toAddress(rows[0]) : null;
}

/**
 * Locks all of a user's address rows for the rest of the transaction, so two
 * concurrent "set default" / delete requests cannot interleave.
 */
export async function lockUserAddresses(db: Db, userId: string): Promise<void> {
  await db.query('SELECT id FROM addresses WHERE user_id = $1 FOR UPDATE', [userId]);
}

export async function countActive(db: Db, userId: string): Promise<number> {
  const rows = await db.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM addresses WHERE user_id = $1 AND archived_at IS NULL',
    [userId],
  );
  return rows[0]!.n;
}

/** The encrypted column values for an address. */
async function sealed(a: Pick<AddressInput, 'line1' | 'landmark' | 'lat' | 'lng'>) {
  return [await encryptField(a.line1), await encryptField(a.landmark), await encryptNumber(a.lat ?? null), await encryptNumber(a.lng ?? null)] as const;
}

export async function insert(db: Db, userId: string, a: AddressInput): Promise<string> {
  const [line1, landmark, lat, lng] = await sealed(a);
  const rows = await db.query<{ id: string }>(
    `INSERT INTO addresses (user_id, label, line1, landmark, city, pincode, lat, lng)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [userId, a.label, line1, landmark, a.city, a.pincode, lat, lng],
  );
  return rows[0]!.id;
}

export async function update(db: Db, userId: string, id: string, a: AddressInput): Promise<void> {
  const [line1, landmark, lat, lng] = await sealed(a);
  await db.query(
    `UPDATE addresses
        SET label = $3, line1 = $4, landmark = $5, city = $6, pincode = $7, lat = $8, lng = $9, updated_at = now()
      WHERE id = $1 AND user_id = $2 AND archived_at IS NULL`,
    [id, userId, a.label, line1, landmark, a.city, a.pincode, lat, lng],
  );
}

/**
 * Makes `id` the only default (or clears the default when id is null) and
 * mirrors it into donor_profiles. Call inside a transaction after locking.
 */
export async function setDefault(db: Db, userId: string, id: string | null): Promise<void> {
  await db.query(
    'UPDATE addresses SET is_default = false WHERE user_id = $1 AND is_default AND id IS DISTINCT FROM $2',
    [userId, id],
  );
  if (id) {
    await db.query('UPDATE addresses SET is_default = true, updated_at = now() WHERE id = $1 AND user_id = $2', [id, userId]);
  }
  await db.query('UPDATE donor_profiles SET default_address_id = $2 WHERE user_id = $1', [userId, id]);
}

/** Most recently created remaining address, used to pick a new default. */
export async function newestOtherId(db: Db, userId: string, excludeId: string): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `SELECT id FROM addresses WHERE user_id = $1 AND id <> $2 AND archived_at IS NULL
      ORDER BY created_at DESC LIMIT 1`,
    [userId, excludeId],
  );
  return rows[0]?.id ?? null;
}

/** How many donations reference the address: still active, and in total. */
export async function donationRefs(db: Db, id: string): Promise<{ active: number; total: number }> {
  const rows = await db.query<{ active: number; total: number }>(
    `SELECT count(*) FILTER (WHERE status = ANY($2))::int AS active, count(*)::int AS total
       FROM donations WHERE pickup_address_id = $1`,
    [id, ACTIVE_DONATION_STATUSES],
  );
  return rows[0]!;
}

export async function hardDelete(db: Db, userId: string, id: string): Promise<void> {
  await db.query('DELETE FROM addresses WHERE id = $1 AND user_id = $2', [id, userId]);
}

/** Hides an address that past donations still point to (keeps their history intact). */
export async function archive(db: Db, userId: string, id: string): Promise<void> {
  await db.query(
    'UPDATE addresses SET archived_at = now(), is_default = false, updated_at = now() WHERE id = $1 AND user_id = $2',
    [id, userId],
  );
}
