import type { AppConfig } from '../config';
import { pgErrorCode, type Db } from '../db/client';
import * as usersRepo from '../db/users.repo';
import { AppError, errors } from '../lib/errors';
import { dummyVerify, hashPassword, verifyPassword } from '../lib/password';
import type { LoginInput, RegisterInput } from '../schemas/auth';
import { issueToken, type IssuedToken } from './token.service';

export interface AuthResult extends IssuedToken {
  user: usersRepo.PublicUser;
}

/** Creates a donor or NGO account (+ its profile row) and logs it in. */
export async function register(db: Db, config: AppConfig, input: RegisterInput): Promise<AuthResult> {
  const { hash, salt } = await hashPassword(input.password, config.pbkdf2Iterations);

  let userId: string;
  try {
    userId = await db.transaction(async (tx) => {
      const id = await usersRepo.insertUser(tx, {
        role: input.role,
        name: input.name,
        email: input.email,
        phone: input.phone,
        passwordHash: hash,
        salt,
      });
      if (input.role === 'donor') {
        await usersRepo.insertDonorProfile(tx, id);
      } else if (input.organization) {
        // Phase 1 style sign-up with organization basics. New organizations
        // always start as "pending" until an admin verifies them.
        await usersRepo.insertOrganization(tx, { userId: id, ...input.organization });
      }
      // Otherwise the NGO completes its profile in the onboarding wizard.
      return id;
    });
  } catch (err) {
    if (pgErrorCode(err) === '23505') {
      throw errors.conflict('An account with this email already exists. Try logging in instead.');
    }
    throw err;
  }

  const user = (await usersRepo.findPublicUserById(db, userId))!;
  return { ...(await issueToken(config, user)), user };
}

const INVALID_LOGIN = () => new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');

export async function login(db: Db, config: AppConfig, input: LoginInput): Promise<AuthResult> {
  const creds = await usersRepo.findCredentialsByEmail(db, input.email);
  if (!creds) {
    // Same work as a real check so timing does not reveal whether the email exists.
    await dummyVerify(input.password, config.pbkdf2Iterations);
    throw INVALID_LOGIN();
  }

  const { ok, iterations } = await verifyPassword(input.password, creds.password_hash, creds.salt);
  if (!ok) throw INVALID_LOGIN();
  if (creds.status !== 'active') {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact support.');
  }

  // PBKDF2_ITERATIONS was changed since this hash was made: upgrade it now
  // that we have the plaintext. Failure here must not block the login.
  if (iterations !== config.pbkdf2Iterations) {
    try {
      const fresh = await hashPassword(input.password, config.pbkdf2Iterations);
      await usersRepo.updateUser(db, creds.id, { passwordHash: fresh.hash, salt: fresh.salt });
    } catch (err) {
      console.error('Password rehash failed', err);
    }
  }

  const user = (await usersRepo.findPublicUserById(db, creds.id))!;
  return { ...(await issueToken(config, user)), user };
}
