import * as addressesRepo from '../db/addresses.repo';
import type { Db } from '../db/client';
import * as repo from '../db/donations.repo';
import { errors } from '../lib/errors';
import { toPage } from '../schemas/common';
import type { DonationInput, DonorListQuery } from '../schemas/donations';
import { allowedNext, expireStaleRequests, transitionDonation, userActor } from './donationStateMachine';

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
  return {
    donation: {
      ...donation,
      // What the donor can do next, straight from the state machine.
      actions: {
        edit: donation.status === 'DRAFT',
        delete: donation.status === 'DRAFT',
        request: next.includes('REQUESTED'),
        cancel: next.includes('CANCELLED'),
        cancelReasonRequired: donation.status === 'ACCEPTED',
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
