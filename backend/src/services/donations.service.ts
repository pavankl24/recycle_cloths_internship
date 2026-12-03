import * as addressesRepo from '../db/addresses.repo';
import type { Db } from '../db/client';
import * as repo from '../db/donations.repo';
import { errors } from '../lib/errors';
import { notifyEvent } from '../notifications/notifier';
import { toPage } from '../schemas/common';
import type { DonationInput, DonorListQuery } from '../schemas/donations';
import * as pickups from '../db/pickups.repo';
import { istStamp, toCsv } from '../lib/csv';
import type { HistoryQuery } from '../schemas/scheduling';
import { allowedNext, expireStaleRequests, transitionDonation, userActor } from './donationStateMachine';
import { MAX_RESCHEDULES } from './slots.service';

/** Donor-side donations. Every function is scoped to the calling donor. */

const notFound = () => errors.notFound('Donation not found.');

/** Draft-only checks shared by create and update: own address, active categories. */
async function checkDraftInput(db: Db, donorId: string, input: DonationInput): Promise<void> {
  if (input.pickupAddressId && !(await addressesRepo.findOwned(db, donorId, input.pickupAddressId))) {
    throw errors.field('pickupAddressId', 'Choose one of your saved addresses.');
  }
  const ids = [...new Set(input.items.map((i) => i.categoryId))];
  const active = await repo.activeCategoryIds(db, ids);
  const bad = input.items.findIndex((i) => !active.has(i.categoryId));
  if (bad >= 0) throw errors.field(`items.${bad}.categoryId`, 'This category is not available. Please choose another.');
}

export async function create(db: Db, donorId: string, input: DonationInput) {
  await checkDraftInput(db, donorId, input);
  const id = await db.transaction(async (tx) => {
    const newId = await repo.insertDraft(tx, donorId, input);
    await repo.replaceItems(tx, newId, input.items);
    return newId;
  });
  return detail(db, donorId, id);
}

export async function update(db: Db, donorId: string, id: string, input: DonationInput) {
  await checkDraftInput(db, donorId, input);
  await db.transaction(async (tx) => {
    const current = await repo.lockOwned(tx, donorId, id);
    if (!current) throw notFound();
    if (current.status !== 'DRAFT') {
      throw errors.conflict('Only drafts can be edited. This donation has already been sent.', 'NOT_DRAFT');
    }
    await repo.updateDraft(tx, id, input);
    await repo.replaceItems(tx, id, input.items);
  });
  return detail(db, donorId, id);
}

export async function remove(db: Db, donorId: string, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const current = await repo.lockOwned(tx, donorId, id);
    if (!current) throw notFound();
    if (current.status !== 'DRAFT') {
      throw errors.conflict('Only drafts can be deleted. Cancel the donation instead.', 'NOT_DRAFT');
    }
    await repo.deleteDraft(tx, id);
  });
}

export async function list(db: Db, donorId: string, q: DonorListQuery) {
  await expireStaleRequests(db, { donorId });
  const { items, total, counts } = await repo.listForDonor(db, donorId, q);
  return { ...toPage(items, total, q.page, q.pageSize), counts };
}

export async function detail(db: Db, donorId: string, id: string) {
  await expireStaleRequests(db, { donorId });
  const donation = await repo.findForDonor(db, donorId, id);
  if (!donation) throw notFound();
  const next = allowedNext(donation.status, 'donor');
  const pickup = await pickups.pickupInfo(db, id);
  return {
    donation: {
      ...donation,
      ...pickup,
      // What the donor can do next, straight from the state machine.
      actions: {
        edit: donation.status === 'DRAFT',
        delete: donation.status === 'DRAFT',
        request: next.includes('REQUESTED'),
        cancel: next.includes('CANCELLED'),
        cancelReasonRequired: donation.status === 'ACCEPTED' || donation.status === 'SCHEDULED',
        proposeSlot: donation.status === 'ACCEPTED',
        reschedule: donation.status === 'SCHEDULED' && pickup.rescheduleCount < MAX_RESCHEDULES,
        rate: donation.status === 'DISTRIBUTED' && !pickup.rating,
      },
    },
  };
}

export async function sendRequest(db: Db, donorId: string, id: string, orgId: string, requestExpiryDays: number) {
  await transitionDonation(db, id, 'REQUESTED', userActor({ sub: donorId, role: 'donor' }), { orgId, requestExpiryDays });
  return detail(db, donorId, id);
}

export async function cancel(db: Db, donorId: string, id: string, reason: string | null | undefined) {
  await transitionDonation(db, id, 'CANCELLED', userActor({ sub: donorId, role: 'donor' }), { reason });
  return detail(db, donorId, id);
}

/** Ranked organizations for one of the donor's donations. */
export async function suggest(db: Db, donorId: string, q: { donationId: string; type?: 'ngo' | 'orphanage' | 'individual'; category?: number }) {
  const donation = await repo.findForDonor(db, donorId, q.donationId);
  if (!donation) throw notFound();
  if (!donation.pickupAddress) {
    throw errors.field('pickupAddressId', 'Choose a pickup address first, so we can find organizations that collect there.');
  }
  const city = donation.pickupAddress.city;
  const organizations = await repo.suggestOrgs(db, q.donationId, city, { type: q.type, category: q.category });
  return { city, organizations };
}

/** Rating 1–5 for a distributed donation; once per donation. */
export async function rate(db: Db, donorId: string, id: string, score: number, comment: string | null) {
  await db.transaction(async (tx) => {
    const d = await repo.lockOwned(tx, donorId, id);
    if (!d) throw notFound();
    if (d.status !== 'DISTRIBUTED') throw errors.conflict('You can rate a donation once it has been distributed.', 'NOT_DISTRIBUTED');
    if (!(await pickups.insertRating(tx, id, donorId, score, comment))) {
      throw errors.conflict('You have already rated this donation.', 'ALREADY_RATED');
    }
    await notifyEvent(tx, 'rated', id, { data: { score } });
  });
  return detail(db, donorId, id);
}

export async function history(db: Db, donorId: string, q: HistoryQuery) {
  await expireStaleRequests(db, { donorId });
  const { items, total } = await pickups.history(db, 'donor', donorId, q);
  return toPage(items, total, q.page, q.pageSize);
}

export const HISTORY_CSV_HEADER = [
  'Donation ID', 'Status', 'Items', 'Item count', 'Organization', 'City', 'Created (IST)', 'Requested (IST)',
  'Pickup (IST)', 'Collected (IST)', 'Distributed (IST)', 'People helped', 'Rating',
];

export async function historyCsv(db: Db, ownerId: string, viewer: 'donor' | 'ngo', q: HistoryQuery): Promise<string> {
  const { items } = await pickups.history(db, viewer, ownerId, q, { all: true });
  const header = viewer === 'donor' ? HISTORY_CSV_HEADER : HISTORY_CSV_HEADER.map((h) => (h === 'Organization' ? 'Donor' : h));
  return toCsv(
    header,
    items.map((r) => [
      r.id, r.status, r.itemsSummary, r.itemCount, r.counterpart, r.city, istStamp(r.createdAt), istStamp(r.requestedAt),
      istStamp(r.scheduledStart), istStamp(r.collectedAt), istStamp(r.distributedAt), r.beneficiariesHelped, r.rating,
    ]),
  );
}
