import type { Db } from '../db/client';
import * as repo from '../db/donations.repo';
import { errors } from '../lib/errors';
import { toPage } from '../schemas/common';
import type { NgoListQuery } from '../schemas/donations';
import { expireStaleRequests, transitionDonation, userActor } from './donationStateMachine';

/**
 * Incoming donation requests for the calling NGO's own organization.
 * Donors' full address and phone stay hidden until the NGO accepts.
 */

async function myOrgId(db: Db, userId: string): Promise<string> {
  const orgId = await repo.orgIdForUser(db, userId);
  if (!orgId) throw errors.conflict('Set up your organization profile first.', 'NO_ORGANIZATION');
  return orgId;
}

export async function inbox(db: Db, userId: string, q: NgoListQuery) {
  const orgId = await myOrgId(db, userId);
  await expireStaleRequests(db, { orgId });
  const { items, total, counts } = await repo.inboxForOrg(db, orgId, q);
  return { ...toPage(items, total, q.page, q.pageSize), counts };
}

export async function detail(db: Db, userId: string, donationId: string) {
  const orgId = await myOrgId(db, userId);
  await expireStaleRequests(db, { orgId });
  const request = await repo.requestForOrg(db, orgId, donationId);
  if (!request) throw errors.notFound('Donation request not found.');
  return { request };
}

export async function accept(db: Db, userId: string, donationId: string, note: string | null | undefined) {
  await myOrgId(db, userId);
  await transitionDonation(db, donationId, 'ACCEPTED', userActor({ sub: userId, role: 'ngo' }), { reason: note });
  return detail(db, userId, donationId);
}

export async function reject(db: Db, userId: string, donationId: string, reason: string) {
  await myOrgId(db, userId);
  await transitionDonation(db, donationId, 'REJECTED', userActor({ sub: userId, role: 'ngo' }), { reason });
  return detail(db, userId, donationId);
}
