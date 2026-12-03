import type { Db } from '../db/client';
import * as usersRepo from '../db/users.repo';
import { AppError, errors } from '../lib/errors';
import type { UpdateMeInput } from '../schemas/users';

/**
 * Loads the caller's profile. A valid token for a user who was since deleted
 * or suspended is treated as logged out / forbidden.
 */
export async function getMe(db: Db, userId: string): Promise<usersRepo.PublicUser> {
  const user = await usersRepo.findPublicUserById(db, userId);
  if (!user || user.status === 'deleted') throw errors.unauthorized('Your account no longer exists. Please log in again.');
  if (user.status !== 'active') {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact support.');
  }
  return user;
}

/** Name / phone only (password: auth.service changePassword). */
export async function updateMe(db: Db, userId: string, input: UpdateMeInput): Promise<usersRepo.PublicUser> {
  await getMe(db, userId); // existence + status check
  await usersRepo.updateUser(db, userId, { name: input.name, phone: input.phone });
  return (await usersRepo.findPublicUserById(db, userId))!;
}
