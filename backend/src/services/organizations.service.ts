import type { Db } from '../db/client';
import * as notifications from '../db/notifications.repo';
import * as repo from '../db/organizations.repo';
import { errors } from '../lib/errors';
import { toPage, type Page } from '../schemas/common';
import type { OrganizationInput, PublicListQuery } from '../schemas/organizations';

/**
 * NGO onboarding rules
 * ────────────────────
 * - One organization per NGO account.
 * - New profiles start as "pending" with submitted_at = now.
 * - pending  → editable, stays pending.
 * - rejected → editing = resubmitting: back to pending, reason cleared, logged as "reopen".
 * - verified → editable; changing the name or registration number needs a fresh
 *              review, so it returns to pending and is logged as "reopen".
 *              Other edits (description, contact, cities…) keep it verified.
 */

async function assertCategories(db: Db, ids: number[]) {
  const found = await repo.existingCategoryIds(db, ids);
  if (found.size !== ids.length) throw errors.field('categoryIds', 'One or more selected categories do not exist.');
}

export async function create(db: Db, userId: string, input: OrganizationInput): Promise<repo.PrivateOrg> {
  await db.transaction(async (tx) => {
    // Serialise per user, so a double-click cannot create two organizations.
    await tx.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (await repo.findByUserId(tx, userId)) {
      throw errors.conflict('You already have an organization profile. Edit it instead.', 'ORGANIZATION_EXISTS');
    }
    await assertCategories(tx, input.categoryIds);
    const addressId = await repo.saveAddress(tx, userId, null, input.address, input.city);
    const orgId = await repo.insert(tx, userId, input, addressId);
    await repo.replaceCategories(tx, orgId, input.categoryIds);
    await notifications.notifyAdmins(tx, `New organization to review: ${input.name} (${input.city}).`, `/admin/verifications?open=${orgId}`);
  });
  return (await repo.findByUserId(db, userId))!;
}

export async function getMine(db: Db, userId: string): Promise<repo.PrivateOrg> {
  const org = await repo.findByUserId(db, userId);
  if (!org) throw errors.notFound('You have not created your organization profile yet.');
  return org;
}

export interface UpdateResult {
  organization: repo.PrivateOrg;
  /** Set when the edit sent the profile back for review. */
  reopened: null | 'resubmitted' | 'identity_changed';
}

export async function updateMine(db: Db, userId: string, input: OrganizationInput): Promise<UpdateResult> {
  const reopened = await db.transaction(async (tx) => {
    const current = await repo.findByUserId(tx, userId, true);
    if (!current) throw errors.notFound('You have not created your organization profile yet.');
    await assertCategories(tx, input.categoryIds);

    const addressId = await repo.saveAddress(tx, userId, current.address?.id ?? null, input.address, input.city);
    await repo.updateDetails(tx, current.id, input, addressId);
    await repo.replaceCategories(tx, current.id, input.categoryIds);

    let reason: UpdateResult['reopened'] = null;
    if (current.verificationStatus === 'rejected') reason = 'resubmitted';
    else if (
      current.verificationStatus === 'verified' &&
      (current.name !== input.name || current.registrationNo !== input.registrationNo)
    ) {
      reason = 'identity_changed';
    }

    if (reason) {
      await repo.setStatus(tx, current.id, {
        status: 'pending',
        rejectionReason: null,
        verifiedBy: null,
        reviewed: false,
        resubmitted: true,
      });
      await repo.logDecision(tx, {
        orgId: current.id,
        adminId: null,
        decision: 'reopen',
        reason:
          reason === 'resubmitted'
            ? 'Organization edited its profile and resubmitted it after rejection.'
            : 'Organization changed its name or registration number; verification needs to be repeated.',
      });
      await notifications.notifyAdmins(
        tx,
        reason === 'resubmitted'
          ? `${input.name} resubmitted their profile for review.`
          : `${input.name} changed its name or registration number and needs re-verification.`,
        `/admin/verifications?open=${current.id}`,
      );
    }
    return reason;
  });
  return { organization: (await repo.findByUserId(db, userId))!, reopened };
}

// ── Public directory ──────────────────────────────────────────────────────

export async function listPublic(db: Db, q: PublicListQuery): Promise<Page<repo.PublicOrg>> {
  const { items, total } = await repo.listPublic(db, q);
  return toPage(items, total, q.page, q.pageSize);
}

export async function getPublic(db: Db, id: string): Promise<repo.PublicOrg> {
  const org = await repo.findPublicById(db, id);
  if (!org) throw errors.notFound('Organization not found.');
  return org;
}
