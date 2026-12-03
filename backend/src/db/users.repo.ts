import { decryptField, encryptField } from '../lib/fieldCrypto';
import type { Role } from '../types';
import type { Db } from './client';

/**
 * Data access for users and their role profiles.
 * Public queries list columns explicitly so password_hash/salt can never
 * leak into an API response by accident; only findCredentialsByEmail and
 * findCredentialsById select them, for password checks.
 */

export type OrgType = 'ngo' | 'orphanage' | 'individual';
export type UserStatus = 'active' | 'suspended' | 'deleted';

export interface PublicUser {
  id: string;
  role: Role;
  name: string;
  email: string;
  phone: string | null;
  status: UserStatus;
  /** True once the current phone number was confirmed with an OTP. */
  phoneVerified: boolean;
  /** Shared demo login: password change and account deletion are disabled. */
  demoAccount: boolean;
  createdAt: string;
  organization: {
    id: string;
    type: OrgType;
    name: string;
    registrationNo: string | null;
    city: string;
    verificationStatus: 'pending' | 'verified' | 'rejected';
    verifiedAt: string | null;
  } | null;
  donorProfile: { defaultAddressId: string | null } | null;
}

export interface UserCredentials {
  id: string;
  role: Role;
  status: UserStatus;
  password_hash: string;
  salt: string;
  token_version: number;
  demo_account: boolean;
}

interface PublicUserRow {
  id: string;
  role: Role;
  name: string;
  email: string;
  phone: string | null;
  status: UserStatus;
  phone_verified: boolean;
  demo_account: boolean;
  created_at: Date;
  org_id: string | null;
  org_type: OrgType | null;
  org_name: string | null;
  org_registration_no: string | null;
  org_city: string | null;
  org_verification_status: 'pending' | 'verified' | 'rejected' | null;
  org_verified_at: Date | null;
  donor_user_id: string | null;
  donor_default_address_id: string | null;
}

const PUBLIC_USER_SELECT = `
  SELECT u.id, u.role, u.name, u.email, u.phone, u.status, u.created_at, u.demo_account,
         (u.phone_verified_at IS NOT NULL AND u.phone IS NOT NULL) AS phone_verified,
         o.id AS org_id, o.type AS org_type, o.name AS org_name,
         o.registration_no AS org_registration_no, o.city AS org_city,
         o.verification_status AS org_verification_status, o.verified_at AS org_verified_at,
         dp.user_id AS donor_user_id, dp.default_address_id AS donor_default_address_id
    FROM users u
    LEFT JOIN organizations o ON o.user_id = u.id
    LEFT JOIN donor_profiles dp ON dp.user_id = u.id`;

async function toPublicUser(r: PublicUserRow): Promise<PublicUser> {
  return {
    id: r.id,
    role: r.role,
    name: r.name,
    email: r.email,
    phone: await decryptField(r.phone),
    status: r.status,
    phoneVerified: r.phone_verified,
    demoAccount: r.demo_account,
    createdAt: r.created_at.toISOString(),
    organization: r.org_id
      ? {
          id: r.org_id,
          type: r.org_type!,
          name: r.org_name!,
          registrationNo: r.org_registration_no,
          city: r.org_city!,
          verificationStatus: r.org_verification_status!,
          verifiedAt: r.org_verified_at?.toISOString() ?? null,
        }
      : null,
    donorProfile: r.donor_user_id ? { defaultAddressId: r.donor_default_address_id } : null,
  };
}

export async function findPublicUserById(db: Db, id: string): Promise<PublicUser | null> {
  const rows = await db.query<PublicUserRow>(`${PUBLIC_USER_SELECT} WHERE u.id = $1`, [id]);
  return rows[0] ? await toPublicUser(rows[0]) : null;
}

export async function findCredentialsByEmail(db: Db, email: string): Promise<UserCredentials | null> {
  const rows = await db.query<UserCredentials>(
    'SELECT id, role, status, password_hash, salt, token_version, demo_account FROM users WHERE email = $1',
    [email],
  );
  return rows[0] ?? null;
}

export async function findCredentialsById(db: Db, id: string): Promise<UserCredentials | null> {
  const rows = await db.query<UserCredentials>(
    'SELECT id, role, status, password_hash, salt, token_version, demo_account FROM users WHERE id = $1',
    [id],
  );
  return rows[0] ?? null;
}

export async function insertUser(
  db: Db,
  u: { role: Role; name: string; email: string; phone: string | null; passwordHash: string; salt: string },
): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `INSERT INTO users (role, name, email, phone, password_hash, salt)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [u.role, u.name, u.email, await encryptField(u.phone), u.passwordHash, u.salt],
  );
  return rows[0]!.id;
}

export async function insertDonorProfile(db: Db, userId: string): Promise<void> {
  await db.query('INSERT INTO donor_profiles (user_id) VALUES ($1)', [userId]);
}

export async function insertOrganization(
  db: Db,
  o: { userId: string; type: OrgType; name: string; registrationNo: string | null; city: string },
): Promise<void> {
  await db.query(
    `INSERT INTO organizations (user_id, type, name, registration_no, city, service_cities, submitted_at)
     VALUES ($1, $2, $3, $4, $5, ARRAY[$5], now())`,
    [o.userId, o.type, o.name, o.registrationNo, o.city],
  );
}

/** Partial update; only provided fields change. */
export async function updateUser(
  db: Db,
  id: string,
  patch: { name?: string; phone?: string | null; passwordHash?: string; salt?: string },
): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (column: string, value: unknown) => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };
  if (patch.name !== undefined) add('name', patch.name);
  if (patch.phone !== undefined) {
    // Ciphertext differs every time, so compare the decrypted value: only a
    // DIFFERENT number is stored and must be verified again.
    const current = (await db.query<{ phone: string | null }>('SELECT phone FROM users WHERE id = $1', [id]))[0];
    if ((await decryptField(current?.phone)) !== patch.phone) {
      add('phone', await encryptField(patch.phone));
      sets.push('phone_verified_at = NULL');
    }
  }
  if (patch.passwordHash !== undefined && patch.salt !== undefined) {
    add('password_hash', patch.passwordHash);
    add('salt', patch.salt);
  }
  if (sets.length === 0) return;
  params.push(id);
  await db.query(
    `UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length}`,
    params,
  );
}
