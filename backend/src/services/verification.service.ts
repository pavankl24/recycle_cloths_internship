import type { Db } from '../db/client';
import * as notifications from '../db/notifications.repo';
import * as repo from '../db/organizations.repo';
import { audit } from '../lib/audit';
import { errors } from '../lib/errors';
import { toPage } from '../schemas/common';
import type { AdminListQuery, VerifyInput } from '../schemas/organizations';
import { orgActivity } from './adminMonitor.service';

/**
 * Admin verification.
 *
 * Allowed transitions:
 *   approve: pending  → verified
 *   reject:  pending  → rejected  (reason required)
 *   revoke:  verified → rejected  (reason required; the NGO can edit and resubmit)
 * Anything else is a 409, so two admins acting on the same organization at
 * once cannot both succeed (the row is locked for the transaction).
 */

const ALLOWED_FROM: Record<VerifyInput['decision'], repo.OrgStatus> = {
  approve: 'pending',
  reject: 'pending',
  revoke: 'verified',
};

/** "Reason text" → "Reason text." (exactly one closing full stop). */
const sentence = (s: string | null) => `${(s ?? '').trim().replace(/[.\s]+$/, '')}.`;

const NOTIFY: Record<VerifyInput['decision'], (name: string, reason: string | null) => string> = {
  approve: (name) => `Good news! ${name} is now verified. Donors can find you and send donations.`,
  reject: (name, reason) =>
    `${name} was not approved yet. Reason: ${sentence(reason)} You can edit your profile and resubmit.`,
  revoke: (name, reason) =>
    `Verification for ${name} was withdrawn. Reason: ${sentence(reason)} Please update your profile and resubmit.`,
};

export async function queue(db: Db, q: AdminListQuery) {
  const { items, total, counts } = await repo.adminList(db, q);
  // Phase 5: activity counts per organization (requests, distributed, rating…).
  const activity = await orgActivity(db, items.map((o) => o.id));
  return { ...toPage(items.map((o) => ({ ...o, activity: activity.get(o.id) ?? null })), total, q.page, q.pageSize), counts };
}

export async function detail(db: Db, id: string) {
  const organization = await repo.findById(db, id);
  if (!organization) throw errors.notFound('Organization not found.');
  // Sequential: one pg client runs one query at a time.
  const account = await repo.accountForOrg(db, id);
  const history = await repo.history(db, id);
  return { organization, account, history };
}

export async function decide(db: Db, adminId: string, id: string, input: VerifyInput) {
  await db.transaction(async (tx) => {
    const org = await repo.findById(tx, id, true);
    if (!org) throw errors.notFound('Organization not found.');

    const expected = ALLOWED_FROM[input.decision];
    if (org.verificationStatus !== expected) {
      throw errors.conflict(
        `Cannot ${input.decision} an organization that is ${org.verificationStatus}. Only ${expected} organizations can be ${
          input.decision === 'approve' ? 'approved' : input.decision === 'reject' ? 'rejected' : 'revoked'
        }.`,
        'INVALID_TRANSITION',
      );
    }

    await repo.setStatus(tx, id, {
      status: input.decision === 'approve' ? 'verified' : 'rejected',
      rejectionReason: input.decision === 'approve' ? null : input.reason,
      verifiedBy: adminId,
      reviewed: true,
    });
    await repo.logDecision(tx, { orgId: id, adminId, decision: input.decision, reason: input.reason });
    await audit(tx, adminId, `organization.${input.decision}`, 'organization', id, { reason: input.reason });
    await notifications.create(tx, org.userId, NOTIFY[input.decision](org.name, input.reason), '/ngo/status');
  });
  return detail(db, id);
}
