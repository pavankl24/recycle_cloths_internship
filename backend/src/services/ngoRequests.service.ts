import type { Db } from '../db/client';
import * as repo from '../db/donations.repo';
import * as pickups from '../db/pickups.repo';
import { errors } from '../lib/errors';
import { toPage } from '../schemas/common';
import type { NgoListQuery } from '../schemas/donations';
import type { HistoryQuery } from '../schemas/scheduling';
import { expireStaleRequests, transitionDonation, userActor } from './donationStateMachine';
import { historyCsv as buildHistoryCsv } from './donations.service';
import { MAX_RESCHEDULES } from './slots.service';

/**
 * Incoming donation requests and pickups for the calling NGO's own
 * organization. Donors' full address and phone stay hidden until the NGO
 * accepts, and are hidden again once the donation is distributed or closed.
 */

export async function myOrgId(db: Db, userId: string): Promise<string> {
  const orgId = await repo.orgIdForUser(db, userId);
  if (!orgId) throw errors.conflict('Set up your organization profile first.', 'NO_ORGANIZATION');
  return orgId;
}

const actor = (userId: string) => userActor({ sub: userId, role: 'ngo' });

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
  // Schedule and outcome only for the organization the donation is with now.
  const mine = request.donationStatus !== null;
  const pickup = mine ? await pickups.pickupInfo(db, donationId) : null;
  const s = request.donationStatus;
  return {
    request: {
      ...request,
      ...(pickup ?? {}),
      actions: {
        accept: request.requestStatus === 'pending',
        reject: request.requestStatus === 'pending',
        proposeSlot: s === 'ACCEPTED',
        reschedule: s === 'SCHEDULED' && (pickup?.rescheduleCount ?? 0) < MAX_RESCHEDULES,
        cancelPickup: s === 'ACCEPTED' || s === 'SCHEDULED',
        markCollected: s === 'SCHEDULED',
        markDistributed: s === 'COLLECTED',
      },
    },
  };
}

export async function accept(db: Db, userId: string, donationId: string, note: string | null | undefined) {
  await myOrgId(db, userId);
  await transitionDonation(db, donationId, 'ACCEPTED', actor(userId), { reason: note });
  return detail(db, userId, donationId);
}

export async function reject(db: Db, userId: string, donationId: string, reason: string) {
  await myOrgId(db, userId);
  await transitionDonation(db, donationId, 'REJECTED', actor(userId), { reason });
  return detail(db, userId, donationId);
}

/** NGO backs out after accepting / scheduling: the donor gets it back as REJECTED. */
export async function cancelPickup(db: Db, userId: string, donationId: string, reason: string) {
  return reject(db, userId, donationId, reason);
}

export async function markCollected(db: Db, userId: string, donationId: string, note: string | null) {
  await myOrgId(db, userId);
  await transitionDonation(db, donationId, 'COLLECTED', actor(userId), { reason: note });
  return detail(db, userId, donationId);
}

export async function markDistributed(db: Db, userId: string, donationId: string, note: string | null, beneficiariesHelped: number | null) {
  await myOrgId(db, userId);
  await transitionDonation(db, donationId, 'DISTRIBUTED', actor(userId), { reason: note, beneficiariesHelped });
  return detail(db, userId, donationId);
}

export async function upcomingPickups(db: Db, userId: string) {
  const orgId = await myOrgId(db, userId);
  return { pickups: await pickups.pickupsForOrg(db, orgId) };
}

export async function history(db: Db, userId: string, q: HistoryQuery) {
  const orgId = await myOrgId(db, userId);
  await expireStaleRequests(db, { orgId });
  const { items, total } = await pickups.history(db, 'ngo', orgId, q);
  return toPage(items, total, q.page, q.pageSize);
}

export async function historyCsv(db: Db, userId: string, q: HistoryQuery) {
  const orgId = await myOrgId(db, userId);
  return buildHistoryCsv(db, orgId, 'ngo', q);
}
