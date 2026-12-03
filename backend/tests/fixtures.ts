/**
 * Test fixtures against the real local database (DATABASE_URL in backend/.env).
 * Every user gets a unique "@example.test" email and is removed by cleanup().
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config';
import { createDb, type Db } from '../src/db/client';
import { configureFieldCrypto, encryptField } from '../src/lib/fieldCrypto';
import { issueToken } from '../src/services/token.service';
import type { Bindings, Role } from '../src/types';
import * as donationsRepo from '../src/db/donations.repo';
import type { Actor } from '../src/services/donationStateMachine';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);
export const DATABASE_URL = process.env.DATABASE_URL ?? '';
if (!DATABASE_URL) throw new Error('Set DATABASE_URL in backend/.env to run the tests.');

/** Worker bindings for app.fetch() in tests (development environment). */
export const testEnv = {
  DATABASE_URL,
  ENVIRONMENT: 'development',
  JWT_SECRET: process.env.JWT_SECRET,
  DATA_ENCRYPTION_KEY: process.env.DATA_ENCRYPTION_KEY,
  CORS_ORIGINS: 'http://localhost:5173',
} as unknown as Bindings;
export const testConfig = loadConfig(testEnv);
// Repositories encrypt/decrypt phone and address fields: same key as the API.
await configureFieldCrypto(testConfig.dataKey, testConfig.dataKeyPrevious);

export const testCtx = { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} } as unknown as ExecutionContext;

/** A valid access token for an existing user (current token_version). */
export async function tokenFor(db: Db, userId: string, role: Role): Promise<string> {
  const tv = (await db.query<{ token_version: number }>('SELECT token_version FROM users WHERE id = $1', [userId]))[0]?.token_version ?? 0;
  return (await issueToken(testConfig, { id: userId, role, tokenVersion: tv })).token;
}

const IST = 330 * 60_000;

/** A slot `daysAhead` days from today (India date) at `startHour`:00 IST, `hours` long. */
export function istSlot(daysAhead: number, startHour: number, hours = 2, startMinute = 0) {
  const todayIst = new Date(Date.now() + IST).toISOString().slice(0, 10);
  const day = new Date(`${todayIst}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + daysAhead);
  const start = new Date(day.getTime() + (startHour * 60 + startMinute) * 60_000 - IST);
  const end = new Date(start.getTime() + hours * 3_600_000);
  return { slotStart: start.toISOString(), slotEnd: end.toISOString(), note: null as string | null };
}
export const tomorrowSlot = () => istSlot(1, 10, 2);

export interface TestOrg {
  orgId: string;
  userId: string;
  actor: Actor;
}
export interface TestDonor {
  id: string;
  addressId: string;
  actor: Actor;
}

export class Fixture {
  readonly db: Db = createDb(DATABASE_URL);
  readonly run = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  readonly userIds: string[] = [];

  async user(role: 'donor' | 'ngo' | 'admin', label: string, phone: string | null = null): Promise<string> {
    const rows = await this.db.query<{ id: string }>(
      `INSERT INTO users (role, name, email, phone, password_hash, salt) VALUES ($1, $2, $3, $4, 'test', 'test') RETURNING id`,
      [role, `${label} Tester`, `${label.toLowerCase()}.${this.run}@example.test`, await encryptField(phone)],
    );
    this.userIds.push(rows[0]!.id);
    return rows[0]!.id;
  }

  async donor(label: string, city = 'Bengaluru'): Promise<TestDonor> {
    const id = await this.user('donor', label, '+919000011122');
    const addressId = (
      await this.db.query<{ id: string }>(
        `INSERT INTO addresses (user_id, line1, city, pincode, is_default) VALUES ($1, $3, $2, '560001', true) RETURNING id`,
        [id, city, await encryptField('7, Private Lane')],
      )
    )[0]!.id;
    return { id, addressId, actor: { type: 'user', userId: id, role: 'donor' } };
  }

  async org(label: string, o: { city?: string; categories?: string[]; suspended?: boolean } = {}): Promise<TestOrg> {
    const userId = await this.user('ngo', label);
    const orgId = (
      await this.db.query<{ id: string }>(
        `INSERT INTO organizations (user_id, type, name, city, service_cities, verification_status, verified_at, suspended)
         VALUES ($1, 'ngo', $2, $3, $4, 'verified', now(), $5) RETURNING id`,
        [userId, `${label} Org ${this.run}`, o.city ?? 'Bengaluru', [o.city ?? 'Bengaluru'], o.suspended ?? false],
      )
    )[0]!.id;
    await this.db.query(`INSERT INTO org_categories (org_id, category_id) SELECT $1, id FROM categories WHERE name = ANY($2)`, [
      orgId,
      o.categories ?? ['Clothes', 'Household Items'],
    ]);
    return { orgId, userId, actor: { type: 'user', userId, role: 'ngo' } };
  }

  async categoryId(name: string): Promise<number> {
    const r = await this.db.query<{ id: number }>('SELECT id FROM categories WHERE name = $1', [name]);
    if (!r[0]) throw new Error('Run `npm run db:seed` first (categories are missing).');
    return r[0].id;
  }

  async draft(donor: TestDonor, items: { category: string; quantity: number }[] = [{ category: 'Men', quantity: 5 }]): Promise<string> {
    const input = {
      items: await Promise.all(items.map(async (i) => ({ categoryId: await this.categoryId(i.category), quantity: i.quantity, condition: 'good' as const, notes: null }))),
      pickupAddressId: donor.addressId,
      preferredNote: null,
    };
    return this.db.transaction(async (tx) => {
      const id = await donationsRepo.insertDraft(tx, donor.id, input);
      await donationsRepo.replaceItems(tx, id, input.items);
      return id;
    });
  }

  status = async (id: string) => (await this.db.query<{ status: string }>('SELECT status FROM donations WHERE id = $1', [id]))[0]!.status;

  notes = (userId: string, donationId: string) =>
    this.db.query<{ type: string; message: string; link: string; donation_id: string }>(
      'SELECT type, message, link, donation_id FROM notifications WHERE user_id = $1 AND donation_id = $2 ORDER BY created_at, id',
      [userId, donationId],
    );

  async cleanup() {
    if (this.userIds.length) {
      await this.db.query('DELETE FROM ratings WHERE donor_id = ANY($1)', [this.userIds]);
      await this.db.query('DELETE FROM donations WHERE donor_id = ANY($1)', [this.userIds]);
      await this.db.query('DELETE FROM organizations WHERE user_id = ANY($1)', [this.userIds]);
      await this.db.query('DELETE FROM users WHERE id = ANY($1)', [this.userIds]);
    }
    await this.db.close();
  }
}
