/**
 * State machine tests against a real PostgreSQL database (DATABASE_URL from
 * backend/.env, migrations applied). Every test user, organization and
 * donation is created here with a unique email suffix and removed afterwards.
 *
 *   npm test -w backend
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../src/db/client';
import * as donationsRepo from '../src/db/donations.repo';
import {
  DONATION_STATUSES,
  SYSTEM,
  TRANSITIONS,
  expireStaleRequests,
  transitionDonation,
  type Actor,
  type DonationStatus,
} from '../src/services/donationStateMachine';
import * as donorService from '../src/services/donations.service';
import * as slots from '../src/services/slots.service';
import { tomorrowSlot } from './fixtures';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error('Set DATABASE_URL in backend/.env to run the tests.');

const RUN = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const db: Db = createDb(DATABASE_URL);
const userIds: string[] = [];

interface Fixtures {
  donor: { id: string; addressId: string; actor: Actor };
  otherDonor: { id: string; addressId: string; actor: Actor };
  admin: Actor;
  ngoNoOrg: Actor;
  /** Verified, Bengaluru, accepts Clothes. */
  ngo1: { orgId: string; userId: string; actor: Actor };
  /** Verified, serves Bengaluru (based in Hosakote), accepts Men. */
  ngo2: { orgId: string; userId: string; actor: Actor };
  /** Verified, Chennai only. */
  chennai: { orgId: string; actor: Actor };
  /** Pending verification, Bengaluru. */
  pending: { orgId: string; actor: Actor };
  /** Verified but suspended, Bengaluru. */
  suspended: { orgId: string; actor: Actor };
  /** Verified, Bengaluru, accepts only Kitchenware. */
  kitchen: { orgId: string; actor: Actor };
  menCategoryId: number;
}
let f: Fixtures;

async function makeUser(role: 'donor' | 'ngo' | 'admin', label: string): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `INSERT INTO users (role, name, email, password_hash, salt) VALUES ($1, $2, $3, 'test', 'test') RETURNING id`,
    [role, `${label} Tester`, `${label.toLowerCase()}.${RUN}@example.test`],
  );
  userIds.push(rows[0]!.id);
  return rows[0]!.id;
}

async function makeAddress(userId: string, city: string): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `INSERT INTO addresses (user_id, line1, city, pincode, is_default) VALUES ($1, '12, Test Street', $2, '560001', true) RETURNING id`,
    [userId, city],
  );
  return rows[0]!.id;
}

async function makeOrg(
  label: string,
  o: { city: string; serviceCities: string[]; categories: string[]; status?: 'verified' | 'pending'; suspended?: boolean },
) {
  const userId = await makeUser('ngo', label);
  const status = o.status ?? 'verified';
  const rows = await db.query<{ id: string }>(
    `INSERT INTO organizations (user_id, type, name, city, service_cities, verification_status, verified_at, suspended)
     VALUES ($1, 'ngo', $2, $3, $4, $5, CASE WHEN $5 = 'verified' THEN now() END, $6) RETURNING id`,
    [userId, `${label} Org ${RUN}`, o.city, o.serviceCities, status, o.suspended ?? false],
  );
  const orgId = rows[0]!.id;
  await db.query(
    `INSERT INTO org_categories (org_id, category_id) SELECT $1, id FROM categories WHERE name = ANY($2) AND active`,
    [orgId, o.categories],
  );
  return { orgId, userId, actor: { type: 'user', userId, role: 'ngo' } as Actor };
}

beforeAll(async () => {
  const men = await db.query<{ id: number }>(`SELECT id FROM categories WHERE name = 'Men' AND active`);
  if (!men[0]) throw new Error('Run `npm run db:seed` first (categories are missing).');

  const donorId = await makeUser('donor', 'Donor');
  const otherId = await makeUser('donor', 'Other');
  const adminId = await makeUser('admin', 'Admin');
  const loneNgo = await makeUser('ngo', 'Lonely');
  f = {
    donor: { id: donorId, addressId: await makeAddress(donorId, 'Bengaluru'), actor: { type: 'user', userId: donorId, role: 'donor' } },
    otherDonor: { id: otherId, addressId: await makeAddress(otherId, 'Bengaluru'), actor: { type: 'user', userId: otherId, role: 'donor' } },
    admin: { type: 'user', userId: adminId, role: 'admin' },
    ngoNoOrg: { type: 'user', userId: loneNgo, role: 'ngo' },
    ngo1: await makeOrg('First', { city: 'Bengaluru', serviceCities: ['Bengaluru'], categories: ['Clothes'] }),
    ngo2: await makeOrg('Second', { city: 'Hosakote', serviceCities: ['Bengaluru'], categories: ['Men'] }),
    chennai: await makeOrg('Chennai', { city: 'Chennai', serviceCities: ['Chennai'], categories: ['Clothes'] }),
    pending: await makeOrg('Pending', { city: 'Bengaluru', serviceCities: [], categories: ['Clothes'], status: 'pending' }),
    suspended: await makeOrg('Suspended', { city: 'Bengaluru', serviceCities: [], categories: ['Clothes'], suspended: true }),
    kitchen: await makeOrg('Kitchen', { city: 'Bengaluru', serviceCities: [], categories: ['Kitchenware'] }),
    menCategoryId: men[0].id,
  };
});

afterAll(async () => {
  if (userIds.length) {
    await db.query('DELETE FROM donations WHERE donor_id = ANY($1)', [userIds]);
    await db.query('DELETE FROM organizations WHERE user_id = ANY($1)', [userIds]);
    await db.query('DELETE FROM users WHERE id = ANY($1)', [userIds]); // addresses & notifications cascade
  }
  await db.close();
});

// ── Helpers ────────────────────────────────────────────────────────────────

async function draft(donor = f.donor, withAddress = true): Promise<string> {
  return db.transaction(async (tx) => {
    const input = {
      items: [{ categoryId: f.menCategoryId, quantity: 5, condition: 'good' as const, notes: null }],
      pickupAddressId: withAddress ? donor.addressId : null,
      preferredNote: null,
    };
    const id = await donationsRepo.insertDraft(tx, donor.id, input);
    await donationsRepo.replaceItems(tx, id, input.items);
    return id;
  });
}

const request = (id: string, orgId = f.ngo1.orgId, actor = f.donor.actor) =>
  transitionDonation(db, id, 'REQUESTED', actor, { orgId, requestExpiryDays: 5 });

async function overdue(id: string) {
  await db.query(`UPDATE donations SET expires_at = now() - interval '1 minute' WHERE id = $1`, [id]);
}

/** A fresh donation (owned by f.donor, sent to ngo1 when needed) in the given status. */
async function donationIn(status: DonationStatus): Promise<string> {
  const id = await draft();
  if (status === 'DRAFT') return id;
  if (status === 'CANCELLED') {
    await transitionDonation(db, id, 'CANCELLED', f.donor.actor);
    return id;
  }
  await request(id);
  if (['ACCEPTED', 'SCHEDULED', 'COLLECTED', 'DISTRIBUTED'].includes(status)) await transitionDonation(db, id, 'ACCEPTED', f.ngo1.actor);
  if (['SCHEDULED', 'COLLECTED', 'DISTRIBUTED'].includes(status)) {
    const slotId = await slots.propose(db, f.donor.actor, id, tomorrowSlot());
    await transitionDonation(db, id, 'SCHEDULED', f.ngo1.actor, { slotId });
  }
  if (['COLLECTED', 'DISTRIBUTED'].includes(status)) await transitionDonation(db, id, 'COLLECTED', f.ngo1.actor);
  if (status === 'DISTRIBUTED') await transitionDonation(db, id, 'DISTRIBUTED', f.ngo1.actor);
  if (status === 'DISPUTED') await transitionDonation(db, id, 'DISPUTED', f.donor.actor, { reason: 'Test dispute' });
  if (status === 'REJECTED') await transitionDonation(db, id, 'REJECTED', f.ngo1.actor, { reason: 'Not needed now' });
  if (status === 'EXPIRED') {
    await overdue(id);
    await transitionDonation(db, id, 'EXPIRED', SYSTEM);
  }
  return id;
}

const statusOf = async (id: string) =>
  (await db.query<{ status: DonationStatus }>('SELECT status FROM donations WHERE id = $1', [id]))[0]!.status;

const history = (id: string) =>
  db.query<{ from_status: string | null; to_status: string; changed_by: string | null; reason: string | null }>(
    'SELECT from_status, to_status, changed_by, reason FROM status_history WHERE donation_id = $1 ORDER BY id',
    [id],
  );

const requestsOf = (id: string) =>
  db.query<{ org_id: string; status: string; rejection_reason: string | null; response_note: string | null }>(
    'SELECT org_id, status, rejection_reason, response_note FROM collection_requests WHERE donation_id = $1 ORDER BY created_at, id',
    [id],
  );

const notificationsFor = (userId: string, donationId: string) =>
  db.query<{ message: string; link: string }>('SELECT message, link FROM notifications WHERE user_id = $1 AND link LIKE $2', [
    userId,
    `%${donationId}`,
  ]);

const rejects = (p: Promise<unknown>, status: number, code?: string) =>
  expect(p).rejects.toMatchObject(code ? { status, code } : { status });

// ── Allowed transitions ────────────────────────────────────────────────────

describe('allowed transitions', () => {
  it('DRAFT → REQUESTED: opens a request, sets a 5-day deadline, logs history and notifies the NGO', async () => {
    const id = await draft();
    const result = await request(id);
    expect(result).toEqual({ donationId: id, from: 'DRAFT', to: 'REQUESTED' });

    const row = (
      await db.query<{ status: string; org_id: string; days: number }>(
        `SELECT status, org_id, round(extract(epoch FROM expires_at - now()) / 86400)::int AS days FROM donations WHERE id = $1`,
        [id],
      )
    )[0]!;
    expect(row).toMatchObject({ status: 'REQUESTED', org_id: f.ngo1.orgId, days: 5 });
    expect(await requestsOf(id)).toMatchObject([{ org_id: f.ngo1.orgId, status: 'pending' }]);
    expect((await history(id)).at(-1)).toMatchObject({ from_status: 'DRAFT', to_status: 'REQUESTED', changed_by: f.donor.id });
    const notes = await notificationsFor(f.ngo1.userId, id);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.link).toBe(`/ngo/requests/${id}`);
  });

  it('DRAFT → CANCELLED by the donor (no organization needed)', async () => {
    const id = await draft();
    await transitionDonation(db, id, 'CANCELLED', f.donor.actor, { reason: 'Changed my mind' });
    expect(await statusOf(id)).toBe('CANCELLED');
    expect((await history(id)).at(-1)).toMatchObject({ from_status: 'DRAFT', to_status: 'CANCELLED', reason: 'Changed my mind' });
  });

  it('REQUESTED → ACCEPTED by the target NGO, with an optional note; the donor is notified', async () => {
    const id = await donationIn('REQUESTED');
    await transitionDonation(db, id, 'ACCEPTED', f.ngo1.actor, { reason: 'See you Saturday' });
    expect(await statusOf(id)).toBe('ACCEPTED');
    expect(await requestsOf(id)).toMatchObject([{ status: 'accepted', response_note: 'See you Saturday' }]);
    expect((await history(id)).at(-1)).toMatchObject({ from_status: 'REQUESTED', to_status: 'ACCEPTED', changed_by: f.ngo1.userId });
    const notes = await notificationsFor(f.donor.id, id);
    expect(notes.some((n) => n.message.includes('accepted') && n.link === `/donor/donations/${id}`)).toBe(true);
  });

  it('REQUESTED → REJECTED by the target NGO requires a reason', async () => {
    const id = await donationIn('REQUESTED');
    await rejects(transitionDonation(db, id, 'REJECTED', f.ngo1.actor), 422, 'VALIDATION_ERROR');
    await rejects(transitionDonation(db, id, 'REJECTED', f.ngo1.actor, { reason: '  ' }), 422);
    expect(await statusOf(id)).toBe('REQUESTED');

    await transitionDonation(db, id, 'REJECTED', f.ngo1.actor, { reason: 'No storage space' });
    expect(await statusOf(id)).toBe('REJECTED');
    expect(await requestsOf(id)).toMatchObject([{ status: 'rejected', rejection_reason: 'No storage space' }]);
    expect((await notificationsFor(f.donor.id, id)).some((n) => n.message.includes('No storage space'))).toBe(true);
  });

  it('REQUESTED → CANCELLED by the donor closes the request and tells the NGO', async () => {
    const id = await donationIn('REQUESTED');
    await transitionDonation(db, id, 'CANCELLED', f.donor.actor);
    expect(await statusOf(id)).toBe('CANCELLED');
    expect(await requestsOf(id)).toMatchObject([{ status: 'cancelled' }]);
    expect((await notificationsFor(f.ngo1.userId, id)).some((n) => n.message.includes('cancelled'))).toBe(true);
  });

  it('REQUESTED → EXPIRED by the system only after the deadline', async () => {
    const id = await donationIn('REQUESTED');
    await rejects(transitionDonation(db, id, 'EXPIRED', SYSTEM), 409, 'NOT_OVERDUE');
    await overdue(id);
    await transitionDonation(db, id, 'EXPIRED', SYSTEM);
    expect(await statusOf(id)).toBe('EXPIRED');
    expect(await requestsOf(id)).toMatchObject([{ status: 'expired' }]);
    expect((await history(id)).at(-1)).toMatchObject({ from_status: 'REQUESTED', to_status: 'EXPIRED', changed_by: null });
  });

  it('ACCEPTED → CANCELLED by the donor requires a reason', async () => {
    const id = await donationIn('ACCEPTED');
    await rejects(transitionDonation(db, id, 'CANCELLED', f.donor.actor), 422, 'VALIDATION_ERROR');
    await transitionDonation(db, id, 'CANCELLED', f.donor.actor, { reason: 'Moving house earlier than planned' });
    expect(await statusOf(id)).toBe('CANCELLED');
    expect(await requestsOf(id)).toMatchObject([{ status: 'cancelled' }]);
    expect((await notificationsFor(f.ngo1.userId, id)).some((n) => n.message.includes('Moving house'))).toBe(true);
  });

  it.each(['REJECTED', 'EXPIRED'] as const)('%s → REQUESTED to a NEW organization opens a second request', async (from) => {
    const id = await donationIn(from);
    await rejects(request(id, f.ngo1.orgId), 409, 'ORG_ALREADY_TRIED');
    await request(id, f.ngo2.orgId);
    expect(await statusOf(id)).toBe('REQUESTED');
    expect(await requestsOf(id)).toMatchObject([
      { org_id: f.ngo1.orgId, status: from === 'REJECTED' ? 'rejected' : 'expired' },
      { org_id: f.ngo2.orgId, status: 'pending' },
    ]);
  });
});

// ── Forbidden transitions ──────────────────────────────────────────────────

describe('forbidden transitions', () => {
  const forbidden = DONATION_STATUSES.flatMap((from) =>
    DONATION_STATUSES.filter((to) => !TRANSITIONS[from][to]).map((to) => [from, to] as const),
  );

  it('covers every pair that is not in the map', () => {
    // 10 statuses → 100 pairs; 24 are allowed (see the map).
    expect(forbidden.length).toBe(100 - 24);
  });

  it.each(forbidden)('%s → %s is rejected with 409 and changes nothing', async (from, to) => {
    const id = await donationIn(from);
    const before = await history(id);
    // The owner can always see the donation, so the 409 comes from the map itself
    // (the map is checked before whose move it is).
    await rejects(
      transitionDonation(db, id, to, f.donor.actor, { orgId: f.ngo2.orgId, reason: 'Some reason here' }),
      409,
      'INVALID_TRANSITION',
    );
    expect(await statusOf(id)).toBe(from);
    expect(await history(id)).toEqual(before);
  });
});

// ── Wrong role / wrong party ───────────────────────────────────────────────

describe('wrong-role attempts', () => {
  it('a donor cannot accept or reject their own request', async () => {
    const id = await donationIn('REQUESTED');
    await rejects(transitionDonation(db, id, 'ACCEPTED', f.donor.actor), 403, 'FORBIDDEN');
    await rejects(transitionDonation(db, id, 'REJECTED', f.donor.actor, { reason: 'Nope nope' }), 403, 'FORBIDDEN');
    expect(await statusOf(id)).toBe('REQUESTED');
  });

  it('the NGO cannot cancel or re-send a donation', async () => {
    const id = await donationIn('REQUESTED');
    await rejects(transitionDonation(db, id, 'CANCELLED', f.ngo1.actor, { reason: 'Busy week' }), 403);
    const rejected = await donationIn('REJECTED');
    // Re-sending is the donor's move, even for the organization that rejected it.
    await rejects(transitionDonation(db, rejected, 'REQUESTED', f.ngo1.actor, { orgId: f.ngo2.orgId }), 403, 'FORBIDDEN');
  });

  it('only the system can expire a request', async () => {
    const id = await donationIn('REQUESTED');
    await overdue(id);
    await rejects(transitionDonation(db, id, 'EXPIRED', f.donor.actor), 403);
    await rejects(transitionDonation(db, id, 'EXPIRED', f.ngo1.actor), 403);
    expect(await statusOf(id)).toBe('REQUESTED');
  });

  it('the system cannot accept, and admins cannot change donations', async () => {
    const id = await donationIn('REQUESTED');
    await rejects(transitionDonation(db, id, 'ACCEPTED', SYSTEM), 403);
    await rejects(transitionDonation(db, id, 'CANCELLED', f.admin), 403);
    expect(await statusOf(id)).toBe('REQUESTED');
  });
});

// ── Ownership ──────────────────────────────────────────────────────────────

describe('ownership violations', () => {
  it("another donor cannot touch someone else's donation (404, no leak)", async () => {
    const id = await donationIn('REQUESTED');
    await rejects(transitionDonation(db, id, 'CANCELLED', f.otherDonor.actor), 404, 'NOT_FOUND');
    const d = await draft();
    await rejects(request(d, f.ngo1.orgId, f.otherDonor.actor), 404);
    expect(await statusOf(id)).toBe('REQUESTED');
  });

  it('an NGO cannot answer a request sent to a different organization', async () => {
    const id = await donationIn('REQUESTED'); // sent to ngo1
    await rejects(transitionDonation(db, id, 'ACCEPTED', f.ngo2.actor), 404);
    await rejects(transitionDonation(db, id, 'ACCEPTED', f.ngoNoOrg), 404);
    expect(await statusOf(id)).toBe('REQUESTED');
  });

  it('unknown donations are 404', async () => {
    await rejects(transitionDonation(db, '00000000-0000-4000-8000-000000000000', 'CANCELLED', f.donor.actor), 404);
  });
});

// ── Choosing an organization ───────────────────────────────────────────────

describe('request validation', () => {
  it.each([
    ['pending verification', () => f.pending.orgId],
    ['suspended', () => f.suspended.orgId],
    ['outside the pickup city', () => f.chennai.orgId],
    ['not accepting any of the items', () => f.kitchen.orgId],
  ])('refuses an organization that is %s', async (_label, org) => {
    const id = await draft();
    await rejects(request(id, org()), 422, 'VALIDATION_ERROR');
    expect(await statusOf(id)).toBe('DRAFT');
  });

  it('needs an organization, a pickup address and at least one item', async () => {
    const noOrg = await draft();
    await rejects(transitionDonation(db, noOrg, 'REQUESTED', f.donor.actor), 422);
    const noAddress = await draft(f.donor, false);
    await rejects(request(noAddress), 422);
    const noItems = await draft();
    await db.query('DELETE FROM donation_items WHERE donation_id = $1', [noItems]);
    await rejects(request(noItems), 409, 'NO_ITEMS');
  });

  it('serves the city through service_cities, not only the home city', async () => {
    const id = await draft();
    await request(id, f.ngo2.orgId); // based in Hosakote, serves Bengaluru
    expect(await statusOf(id)).toBe('REQUESTED');
  });
});

// ── Concurrency ────────────────────────────────────────────────────────────

describe('races', () => {
  it('two simultaneous accepts: exactly one succeeds', async () => {
    const id = await donationIn('REQUESTED');
    const a = createDb(DATABASE_URL);
    const b = createDb(DATABASE_URL);
    try {
      const results = await Promise.allSettled([
        transitionDonation(a, id, 'ACCEPTED', f.ngo1.actor),
        transitionDonation(b, id, 'ACCEPTED', f.ngo1.actor),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
      expect(failed.reason).toMatchObject({ status: 409, code: 'INVALID_TRANSITION' });
    } finally {
      await Promise.all([a.close(), b.close()]);
    }
    expect((await history(id)).filter((h) => h.to_status === 'ACCEPTED')).toHaveLength(1);
    expect((await notificationsFor(f.donor.id, id)).filter((n) => n.message.includes('accepted'))).toHaveLength(1);
  });

  it('accept racing a cancel: one wins, the other gets 409', async () => {
    const id = await donationIn('REQUESTED');
    const a = createDb(DATABASE_URL);
    const b = createDb(DATABASE_URL);
    try {
      const results = await Promise.allSettled([
        transitionDonation(a, id, 'ACCEPTED', f.ngo1.actor),
        transitionDonation(b, id, 'CANCELLED', f.donor.actor),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    } finally {
      await Promise.all([a.close(), b.close()]);
    }
    expect(['ACCEPTED', 'CANCELLED']).toContain(await statusOf(id));
    expect((await requestsOf(id)).filter((r) => r.status === 'pending' || r.status === 'accepted').length).toBeLessThanOrEqual(1);
  });

  it('two simultaneous sends to different NGOs: only one request is opened', async () => {
    const id = await draft();
    const a = createDb(DATABASE_URL);
    const b = createDb(DATABASE_URL);
    try {
      const results = await Promise.allSettled([
        transitionDonation(a, id, 'REQUESTED', f.donor.actor, { orgId: f.ngo1.orgId }),
        transitionDonation(b, id, 'REQUESTED', f.donor.actor, { orgId: f.ngo2.orgId }),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    } finally {
      await Promise.all([a.close(), b.close()]);
    }
    expect(await requestsOf(id)).toHaveLength(1);
  });
});

// ── Expiry ─────────────────────────────────────────────────────────────────

describe('expiry', () => {
  it('expireStaleRequests() expires only overdue requests and notifies both sides', async () => {
    const due = await donationIn('REQUESTED');
    const notDue = await donationIn('REQUESTED');
    await overdue(due);
    const count = await expireStaleRequests(db, { donorId: f.donor.id });
    expect(count).toBeGreaterThanOrEqual(1);
    expect(await statusOf(due)).toBe('EXPIRED');
    expect(await statusOf(notDue)).toBe('REQUESTED');
    expect(await notificationsFor(f.donor.id, due)).toEqual(
      expect.arrayContaining([expect.objectContaining({ message: expect.stringContaining('expired') })]),
    );
    expect((await notificationsFor(f.ngo1.userId, due)).some((n) => n.message.includes('expired'))).toBe(true);
  });

  it('reading donations runs the expiry check lazily', async () => {
    const id = await donationIn('REQUESTED');
    await overdue(id);
    const { donation } = await donorService.detail(db, f.donor.id, id);
    expect(donation.status).toBe('EXPIRED');
    expect(donation.actions.request).toBe(true);
  });

  it('a request accepted just before its deadline is not expired', async () => {
    const id = await donationIn('ACCEPTED');
    await db.query(`UPDATE donations SET expires_at = now() - interval '1 minute' WHERE id = $1`, [id]);
    await expireStaleRequests(db, { donorId: f.donor.id });
    expect(await statusOf(id)).toBe('ACCEPTED');
  });
});

// ── Full re-request story ──────────────────────────────────────────────────

describe('re-request after rejection', () => {
  it('rejected by one NGO, accepted by another; the timeline shows every step', async () => {
    const id = await draft();
    await request(id, f.ngo1.orgId);
    await transitionDonation(db, id, 'REJECTED', f.ngo1.actor, { reason: 'Full this month' });
    await request(id, f.ngo2.orgId);
    await transitionDonation(db, id, 'ACCEPTED', f.ngo2.actor, { reason: 'Happy to help' });

    expect((await history(id)).map((h) => `${h.from_status ?? '∅'}→${h.to_status}`)).toEqual([
      '∅→DRAFT',
      'DRAFT→REQUESTED',
      'REQUESTED→REJECTED',
      'REJECTED→REQUESTED',
      'REQUESTED→ACCEPTED',
    ]);
    const detail = await donationsRepo.findForDonor(db, f.donor.id, id);
    expect(detail!.organization!.id).toBe(f.ngo2.orgId);
    expect(detail!.requests.map((r) => r.status)).toEqual(['rejected', 'accepted']);
    expect(detail!.history.find((h) => h.toStatus === 'REJECTED')!.actorName).toContain('First Org');

    // ngo1 still sees its own rejected request, but not who took it afterwards.
    const ngo1View = await donationsRepo.requestForOrg(db, f.ngo1.orgId, id);
    expect(ngo1View!.requestStatus).toBe('rejected');
    expect(ngo1View!.contact).toBeNull();
    expect(ngo1View!.history.map((h) => h.toStatus)).toEqual(['REQUESTED', 'REJECTED']);
    // ngo2 accepted, so it now sees the pickup address and phone field.
    const ngo2View = await donationsRepo.requestForOrg(db, f.ngo2.orgId, id);
    expect(ngo2View!.contact?.address?.line1).toBe('12, Test Street');
  });
});
