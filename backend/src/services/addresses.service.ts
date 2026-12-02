import type { Db } from '../db/client';
import * as repo from '../db/addresses.repo';
import { errors } from '../lib/errors';
import type { AddressInput } from '../schemas/addresses';

/** Keeps the address book small and pickups manageable. */
export const MAX_ADDRESSES = 10;

const notFound = () => errors.notFound('Address not found.');

export const list = (db: Db, userId: string) => repo.listByUser(db, userId);

export async function create(db: Db, userId: string, input: AddressInput): Promise<repo.Address> {
  const id = await db.transaction(async (tx) => {
    await repo.lockUserAddresses(tx, userId);
    const count = await repo.countActive(tx, userId);
    if (count >= MAX_ADDRESSES) {
      throw errors.conflict(`You can save up to ${MAX_ADDRESSES} addresses. Delete one to add another.`, 'ADDRESS_LIMIT');
    }
    const newId = await repo.insert(tx, userId, input);
    // Exactly one default: the first address is default automatically.
    if (count === 0 || input.isDefault) await repo.setDefault(tx, userId, newId);
    return newId;
  });
  return (await repo.findOwned(db, userId, id))!;
}

export async function update(db: Db, userId: string, id: string, input: AddressInput): Promise<repo.Address> {
  await db.transaction(async (tx) => {
    await repo.lockUserAddresses(tx, userId);
    if (!(await repo.findOwned(tx, userId, id))) throw notFound();
    await repo.update(tx, userId, id, input);
    if (input.isDefault) await repo.setDefault(tx, userId, id);
  });
  return (await repo.findOwned(db, userId, id))!;
}

export async function makeDefault(db: Db, userId: string, id: string): Promise<repo.Address> {
  await db.transaction(async (tx) => {
    await repo.lockUserAddresses(tx, userId);
    if (!(await repo.findOwned(tx, userId, id))) throw notFound();
    await repo.setDefault(tx, userId, id);
  });
  return (await repo.findOwned(db, userId, id))!;
}

/**
 * Deletes an address.
 * - Used by an active donation → 409 (the pickup still needs it).
 * - Used only by finished donations → archived instead, so history stays intact.
 * - Was the default → the newest remaining address becomes the default.
 */
export async function remove(db: Db, userId: string, id: string): Promise<{ newDefaultId: string | null }> {
  return db.transaction(async (tx) => {
    await repo.lockUserAddresses(tx, userId);
    const address = await repo.findOwned(tx, userId, id);
    if (!address) throw notFound();

    const refs = await repo.donationRefs(tx, id);
    if (refs.active > 0) {
      throw errors.conflict(
        'This address is used by a donation that is still in progress. You can delete it once that pickup is finished or cancelled.',
        'ADDRESS_IN_USE',
      );
    }
    if (refs.total > 0) await repo.archive(tx, userId, id);
    else await repo.hardDelete(tx, userId, id);

    let newDefaultId: string | null = null;
    if (address.isDefault) {
      newDefaultId = await repo.newestOtherId(tx, userId, id);
      await repo.setDefault(tx, userId, newDefaultId);
    }
    return { newDefaultId };
  });
}
