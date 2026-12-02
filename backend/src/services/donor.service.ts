import type { Db } from '../db/client';
import * as addressesRepo from '../db/addresses.repo';
import * as usersRepo from '../db/users.repo';
import { errors } from '../lib/errors';
import type { UpdateDonorProfileInput } from '../schemas/donor';
import { getMe } from './users.service';

export interface DonorProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: string;
  defaultAddress: addressesRepo.Address | null;
  addressCount: number;
}

export async function getProfile(db: Db, userId: string): Promise<DonorProfile> {
  const user = await getMe(db, userId); // existence + suspension check
  const addresses = await addressesRepo.listByUser(db, userId);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    createdAt: user.createdAt,
    defaultAddress: addresses.find((a) => a.isDefault) ?? null,
    addressCount: addresses.length,
  };
}

export async function updateProfile(db: Db, userId: string, input: UpdateDonorProfileInput): Promise<DonorProfile> {
  await getMe(db, userId);
  await db.transaction(async (tx) => {
    await usersRepo.updateUser(tx, userId, { name: input.name, phone: input.phone });
    if (input.defaultAddressId) {
      await addressesRepo.lockUserAddresses(tx, userId);
      // Ownership check: someone else's id looks exactly like a missing one.
      if (!(await addressesRepo.findOwned(tx, userId, input.defaultAddressId))) {
        throw errors.field('defaultAddressId', 'Choose one of your saved addresses.');
      }
      await addressesRepo.setDefault(tx, userId, input.defaultAddressId);
    }
  });
  return getProfile(db, userId);
}
