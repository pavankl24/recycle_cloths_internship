import type { AppConfig } from '../config';
import type { Db } from '../db/client';
import * as addressesRepo from '../db/addresses.repo';
import * as usersRepo from '../db/users.repo';
import { AppError, errors } from '../lib/errors';
import { encryptField } from '../lib/fieldCrypto';
import { logInfo } from '../lib/log';
import { verifyPassword } from '../lib/password';
import { getMe } from './users.service';

/**
 * Donor data rights (SECURITY.md "Data minimization and donor rights"):
 *   - export: everything stored about the donor, as one JSON document;
 *   - delete: personal data removed or anonymized; donation records stay
 *     (anonymized) because NGOs' and the platform's impact figures and
 *     dispute history depend on them.
 */

const EXPORT_LIMIT = 5000;

export async function exportDonorData(db: Db, userId: string) {
  const user = await getMe(db, userId);
  const addresses = await addressesRepo.listByUser(db, userId);
  const donations = await db.query(
    `SELECT d.id, d.status, d.preferred_note AS "preferredNote", d.status_reason AS "statusReason",
            d.created_at AS "createdAt", d.updated_at AS "updatedAt", d.scheduled_start AS "scheduledStart",
            d.scheduled_end AS "scheduledEnd", d.collected_at AS "collectedAt", d.distributed_at AS "distributedAt",
            d.beneficiaries_helped AS "beneficiariesHelped", a.city, a.pincode, o.name AS "organization",
            COALESCE((SELECT json_agg(json_build_object('category', c.name, 'quantity', di.quantity, 'condition', di.condition, 'notes', di.notes)
                        ORDER BY c.name)
                        FROM donation_items di JOIN categories c ON c.id = di.category_id WHERE di.donation_id = d.id), '[]') AS items,
            COALESCE((SELECT json_agg(json_build_object('from', h.from_status, 'to', h.to_status, 'reason', h.reason, 'at', h.created_at)
                        ORDER BY h.created_at)
                        FROM status_history h WHERE h.donation_id = d.id), '[]') AS history
       FROM donations d
       LEFT JOIN addresses a ON a.id = d.pickup_address_id
       LEFT JOIN organizations o ON o.id = d.org_id
      WHERE d.donor_id = $1
      ORDER BY d.created_at DESC
      LIMIT ${EXPORT_LIMIT}`,
    [userId],
  );
  const ratings = await db.query(
    `SELECT donation_id AS "donationId", score, comment, created_at AS "createdAt" FROM ratings WHERE donor_id = $1 ORDER BY created_at DESC LIMIT ${EXPORT_LIMIT}`,
    [userId],
  );
  const complaints = await db.query(
    `SELECT id, donation_id AS "donationId", type, description, status, resolution_note AS "resolutionNote", created_at AS "createdAt"
       FROM complaints WHERE raised_by = $1 ORDER BY created_at DESC LIMIT ${EXPORT_LIMIT}`,
    [userId],
  );
  const notifications = await db.query(
    `SELECT message, read, created_at AS "createdAt" FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT ${EXPORT_LIMIT}`,
    [userId],
  );
  return {
    exportedAt: new Date().toISOString(),
    format: 'donate-and-reuse/donor-export@1',
    account: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      phoneVerified: user.phoneVerified,
      createdAt: user.createdAt,
    },
    addresses,
    donations,
    ratings,
    complaints,
    notifications,
  };
}

/** Statuses in which an NGO still needs the donor's address or phone. */
const BLOCKING = ['REQUESTED', 'ACCEPTED', 'SCHEDULED', 'DISPUTED'];

export async function deleteDonorAccount(db: Db, _config: AppConfig, userId: string, password: string): Promise<void> {
  const creds = await usersRepo.findCredentialsById(db, userId);
  if (!creds || creds.status === 'deleted') throw errors.unauthorized();
  if (creds.demo_account) {
    throw new AppError(403, 'DEMO_ACCOUNT', 'A shared demo account cannot be deleted.');
  }
  const { ok } = await verifyPassword(password, creds.password_hash, creds.salt);
  if (!ok) throw errors.field('password', 'Password is incorrect.');

  const removed = await encryptField('[removed]');
  await db.transaction(async (tx) => {
    await tx.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const active = (
      await tx.query<{ n: number }>('SELECT count(*)::int AS n FROM donations WHERE donor_id = $1 AND status = ANY($2)', [userId, BLOCKING])
    )[0]!.n;
    if (active > 0) {
      throw errors.conflict(
        `You have ${active} donation${active === 1 ? '' : 's'} in progress. Cancel ${active === 1 ? 'it' : 'them'} (or wait until the pickup is done) before deleting your account.`,
        'ACTIVE_DONATIONS',
      );
    }

    // Drafts never reached anyone: delete them outright (items/history cascade).
    await tx.query(`DELETE FROM donations WHERE donor_id = $1 AND status = 'DRAFT'`, [userId]);
    // Free-text the donor wrote that could contain personal details.
    await tx.query('UPDATE donations SET preferred_note = NULL WHERE donor_id = $1', [userId]);
    await tx.query('UPDATE ratings SET comment = NULL WHERE donor_id = $1', [userId]);

    // Addresses: city + pincode stay on those referenced by past donations (impact
    // statistics by area); the street, landmark and coordinates are wiped.
    await tx.query('DELETE FROM donor_profiles WHERE user_id = $1', [userId]);
    await tx.query(
      `UPDATE addresses SET line1 = $2, landmark = NULL, lat = NULL, lng = NULL, is_default = false,
              archived_at = COALESCE(archived_at, now()), updated_at = now()
        WHERE user_id = $1`,
      [userId, removed],
    );
    await tx.query(
      `DELETE FROM addresses a WHERE a.user_id = $1 AND NOT EXISTS (SELECT 1 FROM donations d WHERE d.pickup_address_id = a.id)`,
      [userId],
    );

    await tx.query('DELETE FROM notifications WHERE user_id = $1', [userId]);
    await tx.query('DELETE FROM phone_otps WHERE user_id = $1', [userId]);
    await tx.query('DELETE FROM refresh_tokens WHERE user_id = $1', [userId]);

    // The account row stays (donations reference it) but holds nothing personal;
    // the password can never match again and every token is invalidated.
    await tx.query(
      `UPDATE users SET name = 'Deleted donor', email = 'deleted+' || id || '@deleted.invalid', phone = NULL,
              phone_verified_at = NULL, password_hash = 'deleted', salt = 'deleted', status = 'deleted',
              deleted_at = now(), token_version = token_version + 1, updated_at = now()
        WHERE id = $1`,
      [userId],
    );
  });
  logInfo('donor_account_deleted', { userId });
}
