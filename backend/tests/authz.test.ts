/**
 * Authorization matrix over EVERY registered route (real HTTP stack, real DB).
 *
 *  1. The route catalog (src/routes/catalog.ts) and app.routes match exactly,
 *     so a new route cannot ship without an access policy and this test.
 *  2. Every non-public route: no token → 401; a garbage token → 401.
 *  3. Every role-restricted route: each other role → 403.
 *  4. Every allowed role gets past the guards (never 401/403 with placeholders).
 *  5. Every route that touches an owned resource: another user of the SAME
 *     role gets 404 (or 403/422 for ids inside the body) and nothing changes.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/index';
import { ROUTES, routeKey, type RouteSpec } from '../src/routes/catalog';
import * as donorService from '../src/services/donations.service';
import * as ngoService from '../src/services/ngoRequests.service';
import * as slots from '../src/services/slots.service';
import type { Bindings, Role } from '../src/types';
import { Fixture, testCtx, testEnv, tokenFor, tomorrowSlot, type TestDonor, type TestOrg } from './fixtures';

const fx = new Fixture();
const db = fx.db;
// Generous limits: this file sends hundreds of requests from one "IP".
const env = { ...testEnv, AUTH_RATE_LIMIT_MAX: '100000', WRITE_RATE_LIMIT_MAX: '100000', PUBLIC_RATE_LIMIT_MAX: '100000' } as Bindings;
const ROLES: Role[] = ['donor', 'ngo', 'admin'];
const ZERO = '00000000-0000-4000-8000-000000000000';

let donorA: TestDonor;
let donorB: TestDonor;
let ngoA: TestOrg;
let ngoB: TestOrg;
let adminId: string;
const tokens = {} as Record<'donorA' | 'donorB' | 'ngoA' | 'ngoB' | 'admin', string>;
/** Owned by donor A / organization A. */
const res = { accepted: '', pending: '', slot: '', notification: '' };

async function call(method: string, path: string, token?: string, body?: unknown) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await app.fetch(
    new Request(`http://local${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
    env,
    testCtx,
  );
  return r;
}

/** Concrete path with placeholder ids (never an existing resource). */
const placeholder = (path: string) =>
  path.replace(/:slotId|:donationId|:id/g, (m) => (path.startsWith('/admin/categories') && m === ':id' ? '999999' : ZERO));

const allowed = (r: RouteSpec): Role[] => (r.access === 'public' ? [] : r.access === 'auth' ? ROLES : [...r.access]);
// Probes run as the B users, so they can never touch the A resources checked below.
const tokenOf = (role: Role) => (role === 'donor' ? tokens.donorB : role === 'ngo' ? tokens.ngoB : tokens.admin);

beforeAll(async () => {
  donorA = await fx.donor('AuthzA');
  donorB = await fx.donor('AuthzB');
  ngoA = await fx.org('AuthzNgoA');
  ngoB = await fx.org('AuthzNgoB');
  adminId = await fx.user('admin', 'AuthzAdmin');
  tokens.donorA = await tokenFor(db, donorA.id, 'donor');
  tokens.donorB = await tokenFor(db, donorB.id, 'donor');
  tokens.ngoA = await tokenFor(db, ngoA.userId, 'ngo');
  tokens.ngoB = await tokenFor(db, ngoB.userId, 'ngo');
  tokens.admin = await tokenFor(db, adminId, 'admin');

  // Donation accepted by organization A, with a pickup slot proposed by donor A.
  res.accepted = await fx.draft(donorA);
  await donorService.sendRequest(db, donorA.id, res.accepted, ngoA.orgId, 5);
  await ngoService.accept(db, ngoA.userId, res.accepted, null);
  res.slot = await slots.propose(db, donorA.actor, res.accepted, tomorrowSlot());
  // A second donation still waiting for organization A's answer.
  res.pending = await fx.draft(donorA, [{ category: 'Women', quantity: 2 }]);
  await donorService.sendRequest(db, donorA.id, res.pending, ngoA.orgId, 5);
  res.notification = (await db.query<{ id: string }>('SELECT id FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1', [donorA.id]))[0]!.id;
});

afterAll(() => fx.cleanup());

describe('route catalog', () => {
  it('lists exactly the routes the app registers', () => {
    const registered = new Set(app.routes.filter((r) => r.method !== 'ALL').map((r) => routeKey(r.method, r.path)));
    const catalogued = new Set(ROUTES.map((r) => routeKey(r.method, r.path)));
    expect([...registered].filter((k) => !catalogued.has(k)), 'registered but not in catalog').toEqual([]);
    expect([...catalogued].filter((k) => !registered.has(k)), 'in catalog but not registered').toEqual([]);
    expect(catalogued.size).toBe(ROUTES.length); // no duplicates
  });
});

describe('every protected route rejects anonymous callers (401)', () => {
  const protectedRoutes = ROUTES.filter((r) => r.access !== 'public');
  it(`${protectedRoutes.length} routes × (no token, bad token)`, async () => {
    for (const r of protectedRoutes) {
      const path = placeholder(r.path);
      const anon = await call(r.method, path, undefined, r.method === 'GET' ? undefined : {});
      expect([r.method, r.path, anon.status]).toEqual([r.method, r.path, 401]);
      const forged = await call(r.method, path, 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.bad', r.method === 'GET' ? undefined : {});
      expect([r.method, r.path, forged.status]).toEqual([r.method, r.path, 401]);
    }
  });
});

describe('every role-restricted route rejects the other roles (403)', () => {
  for (const role of ROLES) {
    const denied = ROUTES.filter((r) => Array.isArray(r.access) && !r.access.includes(role));
    it(`${role}: ${denied.length} routes`, async () => {
      for (const r of denied) {
        const out = await call(r.method, placeholder(r.path), tokenOf(role), r.method === 'GET' ? undefined : {});
        expect([r.method, r.path, out.status]).toEqual([r.method, r.path, 403]);
      }
    });
  }
});

describe('allowed roles get past the guards', () => {
  it('no allowed role is refused with 401/403, and nothing errors (5xx)', async () => {
    for (const r of ROUTES) {
      for (const role of allowed(r)) {
        // Invalid body / placeholder ids: proves the guard passed without changing data.
        const out = await call(r.method, placeholder(r.path), tokenOf(role), r.method === 'GET' ? undefined : { __probe: true });
        if (r.path === '/users/me/password' || r.path === '/donor/account') expect(out.status).toBe(422);
        expect([r.method, r.path, role, out.status < 500 && out.status !== 401 && out.status !== 403]).toEqual([r.method, r.path, role, true]);
      }
    }
  });
});

describe('owned resources: another user of the same role sees nothing (IDOR)', () => {
  /** [route key, caller, concrete path, body, accepted statuses] */
  type Case = [string, keyof typeof tokens, () => string, () => unknown, number[]];
  const ex = (key: string) => ROUTES.find((r) => routeKey(r.method, r.path) === key)!.example;
  const NOT_FOUND = [404];
  const cases: Case[] = [
    // Donor B against donor A
    ['PUT /addresses/:id', 'donorB', () => `/addresses/${donorA.addressId}`, () => ex('PUT /addresses/:id'), NOT_FOUND],
    ['PATCH /addresses/:id/default', 'donorB', () => `/addresses/${donorA.addressId}/default`, () => undefined, NOT_FOUND],
    ['DELETE /addresses/:id', 'donorB', () => `/addresses/${donorA.addressId}`, () => undefined, NOT_FOUND],
    ['PUT /donor/profile', 'donorB', () => '/donor/profile', () => ({ defaultAddressId: donorA.addressId }), [404, 422]],
    ['GET /organizations/suggest', 'donorB', () => `/organizations/suggest?donationId=${res.pending}`, () => undefined, NOT_FOUND],
    ['POST /donations', 'donorB', () => '/donations', () => ({ ...(ex('POST /donations') as object), pickupAddressId: donorA.addressId }), [404, 422]],
    ['GET /donations/:id', 'donorB', () => `/donations/${res.accepted}`, () => undefined, NOT_FOUND],
    ['PUT /donations/:id', 'donorB', () => `/donations/${res.pending}`, () => ex('PUT /donations/:id'), NOT_FOUND],
    ['DELETE /donations/:id', 'donorB', () => `/donations/${res.pending}`, () => undefined, NOT_FOUND],
    ['POST /donations/:id/request', 'donorB', () => `/donations/${res.pending}/request`, () => ({ orgId: ngoB.orgId }), NOT_FOUND],
    ['POST /donations/:id/cancel', 'donorB', () => `/donations/${res.accepted}/cancel`, () => ex('POST /donations/:id/cancel'), NOT_FOUND],
    ['POST /donations/:id/rating', 'donorB', () => `/donations/${res.accepted}/rating`, () => ex('POST /donations/:id/rating'), NOT_FOUND],
    ['POST /donations/:id/slots', 'donorB', () => `/donations/${res.accepted}/slots`, () => tomorrowSlot(), NOT_FOUND],
    ['POST /donations/:id/reschedule', 'donorB', () => `/donations/${res.accepted}/reschedule`, () => ({ ...tomorrowSlot(), reason: 'Moving it' }), NOT_FOUND],
    ['POST /donations/:id/slots/:slotId/accept', 'donorB', () => `/donations/${res.accepted}/slots/${res.slot}/accept`, () => undefined, NOT_FOUND],
    ['POST /donations/:id/slots/:slotId/decline', 'donorB', () => `/donations/${res.accepted}/slots/${res.slot}/decline`, () => ({ reason: 'Not home' }), NOT_FOUND],
    ['POST /complaints', 'donorB', () => '/complaints', () => ({ donationId: res.accepted, type: 'other', description: 'Trying someone else\'s donation.' }), [403, 404]],
    ['PATCH /notifications/:id/read', 'donorB', () => `/notifications/${res.notification}/read`, () => undefined, NOT_FOUND],
    // NGO B against organization A
    ['GET /ngo/requests/:donationId', 'ngoB', () => `/ngo/requests/${res.pending}`, () => undefined, NOT_FOUND],
    ['POST /ngo/requests/:donationId/accept', 'ngoB', () => `/ngo/requests/${res.pending}/accept`, () => ({ note: null }), NOT_FOUND],
    ['POST /ngo/requests/:donationId/reject', 'ngoB', () => `/ngo/requests/${res.pending}/reject`, () => ex('POST /ngo/requests/:donationId/reject'), NOT_FOUND],
    ['POST /ngo/donations/:id/collected', 'ngoB', () => `/ngo/donations/${res.accepted}/collected`, () => ({ note: null }), NOT_FOUND],
    ['POST /ngo/donations/:id/distributed', 'ngoB', () => `/ngo/donations/${res.accepted}/distributed`, () => ex('POST /ngo/donations/:id/distributed'), NOT_FOUND],
    ['POST /ngo/donations/:id/cancel', 'ngoB', () => `/ngo/donations/${res.accepted}/cancel`, () => ex('POST /ngo/donations/:id/cancel'), NOT_FOUND],
    ['POST /donations/:id/slots', 'ngoB', () => `/donations/${res.accepted}/slots`, () => tomorrowSlot(), NOT_FOUND],
    ['POST /donations/:id/slots/:slotId/accept', 'ngoB', () => `/donations/${res.accepted}/slots/${res.slot}/accept`, () => undefined, NOT_FOUND],
    ['POST /complaints', 'ngoB', () => '/complaints', () => ({ donationId: res.accepted, type: 'other', description: 'Trying another NGO\'s donation.' }), [403, 404]],
    // A donor cannot reach an NGO's notification either (any-role route).
    ['PATCH /notifications/:id/read', 'ngoB', () => `/notifications/${res.notification}/read`, () => undefined, NOT_FOUND],
  ];

  it('covers every route marked "owned" in the catalog', () => {
    const covered = new Set(cases.map((c) => c[0]));
    const owned = ROUTES.filter((r) => r.owned).map((r) => routeKey(r.method, r.path));
    expect(owned.filter((k) => !covered.has(k))).toEqual([]);
  });

  it.each(cases)('%s as %s', async (key, who, path, body, ok) => {
    const [method] = key.split(' ');
    const out = await call(method!, path(), tokens[who], body());
    expect(ok).toContain(out.status);
  });

  it("left donor A's data untouched", async () => {
    expect(await fx.status(res.accepted)).toBe('ACCEPTED');
    expect(await fx.status(res.pending)).toBe('REQUESTED');
    const slot = (await db.query<{ status: string }>('SELECT status FROM slot_proposals WHERE id = $1', [res.slot]))[0]!;
    expect(slot.status).toBe('pending');
    const addr = (await db.query<{ archived_at: Date | null }>('SELECT archived_at FROM addresses WHERE id = $1', [donorA.addressId]))[0]!;
    expect(addr.archived_at).toBeNull();
    const n = (await db.query<{ read: boolean }>('SELECT read FROM notifications WHERE id = $1', [res.notification]))[0]!;
    expect(n.read).toBe(false);
    expect((await db.query('SELECT 1 FROM complaints WHERE donation_id = $1', [res.accepted])).length).toBe(0);
  });

  it('the owner and the accepting organization DO get through (control)', async () => {
    expect((await call('GET', `/donations/${res.accepted}`, tokens.donorA)).status).toBe(200);
    expect((await call('GET', `/ngo/requests/${res.pending}`, tokens.ngoA)).status).toBe(200);
  });
});
