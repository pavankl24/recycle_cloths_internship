import type { AppConfig } from '../config';
import type { Db } from '../db/client';
import * as usersRepo from '../db/users.repo';
import { AppError, errors } from '../lib/errors';
import { hashPassword, verifyPassword } from '../lib/password';
import type { UpdateMeInput } from '../schemas/users';

/**
 * Loads the caller's profile. A valid token for a user who was since deleted
 * or suspended is treated as logged out / forbidden.
 */
export async function getMe(db: Db, userId: string): Promise<usersRepo.PublicUser> {
  const user = await usersRepo.findPublicUserById(db, userId);
  if (!user) throw errors.unauthorized('Your account no longer exists. Please log in again.');
  if (user.status !== 'active') {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact support.');
  }
  return user;
}

export async function updateMe(
  db: Db,
  config: AppConfig,
  userId: string,
  input: UpdateMeInput,
): Promise<usersRepo.PublicUser> {
  await getMe(db, userId); // existence + status check

  const patch: Parameters<typeof usersRepo.updateUser>[2] = { name: input.name, phone: input.phone };

  if (input.newPassword !== undefined) {
    const creds = (await usersRepo.findCredentialsById(db, userId))!;
    const { ok } = await verifyPassword(input.currentPassword ?? '', creds.password_hash, creds.salt);
    if (!ok) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid.', [
        { field: 'currentPassword', message: 'Current password is incorrect.' },
      ]);
    }
    const { hash, salt } = await hashPassword(input.newPassword, config.pbkdf2Iterations);
    patch.passwordHash = hash;
    patch.salt = salt;
  }

  await usersRepo.updateUser(db, userId, patch);
  return (await usersRepo.findPublicUserById(db, userId))!;
}
