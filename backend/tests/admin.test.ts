/** Phase 5: complaints and disputes, admin authorization, KPIs, categories, suspension, CSV, performance. */
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateDemoDataset } from '../scripts/demo-dataset';
import app from '../src/index';
import { loadConfig } from '../src/config';
import { createDb } from '../src/db/client';
import * as categoriesRepo from '../src/db/categories.repo';
import { csvCell } from '../src/lib/csv';
import { historyQuery } from '../src/schemas/scheduling';
import { adminDonationsQuery, kpiQuery, timeseriesQuery } from '../src/schemas/admin';
import * as monitor from '../src/services/adminMonitor.service';
import * as categories from '../src/services/categories.service';
import * as complaints from '../src/services/complaints.service';
import { transitionDonation, type Actor } from '../src/services/donationStateMachine';
import * as donorService from '../src/services/donations.service';
import * as kpi from '../src/services/kpi.service';
import * as ngoService from '../src/services/ngoRequests.service';
import * as reports from '../src/services/reports.service';
import * as slots from '../src/services/slots.service';
import { issueToken } from '../src/services/token.service';
import { DATABASE_URL, Fixture, tomorrowSlot, type TestDonor, type TestOrg } from './fixtures';

const fx = new Fixture();
const db = fx.db;
const CITY = `Testpur ${fx.run.slice(-5).replace(/\d/g, (d) => 'abcdefghij'[Number(d)]!)}`.replace(/(^|\s)\w/g, (m) => m.toUpperCase());
let donor: TestDonor;
let donor2: TestDonor;
let ngo: TestOrg;
let ngo2: TestOrg;
let adminId: string;
let admin: Actor;

beforeAll(async () => {
  donor = await fx.donor('Comp', CITY);
  donor2 = await fx.donor('Second', CITY);
  ngo = await fx.org('Disp', { city: CITY });
  ngo2 = await fx.org('Other', { city: CITY });
  adminId = await fx.user('admin', 'Boss');
  admin = { type: 'user', userId: adminId, role: 'admin' };
});
afterAll(async () => {
  await db.query('DELETE FROM admin_actions WHERE admin_id = $1', [adminId]);
  await fx.cleanup();
});

const rejects = (p: Promise<unknown>, status: number, code?: string) => expect(p).rejects.toMatchObject(code ? { status, code } : { status });
const asDonor = (d: TestDonor) => ({ sub: d.id, role: 'donor' as const });
const asNgo = (o: TestOrg) => ({ sub: o.userId, role: 'ngo' as const });

async function scheduled(d = donor, o = ngo): Promise<string> {
  const id = await fx.draft(d);
  await transitionDonation(db, id, 'REQUESTED', d.actor, { orgId: o.orgId });
  await transitionDonation(db, id, 'ACCEPTED', o.actor);
  const slotId = await slots.propose(db, d.actor, id, tomorrowSlot());
  await slots.accept(db, o.actor, id, slotId);
  return id;
}

// ── Complaints and DISPUTED ────────────────────────────────────────────────

describe('complaint lifecycle', () => {
  it('opening a complaint disputes the donation; resolving with "restore" puts it back', async () => {
    const id = await scheduled();
    const c = await complaints.create(db, asDonor(donor), { donationId: id, type: 'no_show', description: 'Nobody came at the agreed time.' });
    expect(c).toMatchObject({ status: 'open', raisedByRole: 'donor', previousDonationStatus: 'SCHEDULED', donationStatus: 'DISPUTED' });
    expect(await fx.status(id)).toBe('DISPUTED');
    expect((await fx.notes(ngo.userId, id)).at(-1)).toMatchObject({ type: 'complaint_opened' });

    // While disputed only an admin can move it (back) — the NGO can't mark it collected.
    await rejects(transitionDonation(db, id, 'COLLECTED', ngo.actor), 403, 'FORBIDDEN');

    await complaints.adminAct(db, adminId, c.id, { action: 'start_review', note: '', outcome: undefined });
    expect((await complaints.byId(db, c.id))!.status).toBe('in_review');
    await rejects(complaints.adminAct(db, adminId, c.id, { action: 'start_review', note: '', outcome: undefined }), 409);

    const res = await complaints.adminAct(db, adminId, c.id, { action: 'resolve', note: 'Talked to both; pickup rebooked.', outcome: 'restore' });
    expect(res.complaint).toMatchObject({ status: 'resolved', donationOutcome: 'restore', resolutionNote: 'Talked to both; pickup rebooked.' });
    expect(await fx.status(id)).toBe('SCHEDULED');
    const h = await db.query<{ from_status: string; to_status: string; changed_by: string }>(
      'SELECT from_status, to_status, changed_by FROM status_history WHERE donation_id = $1 ORDER BY id DESC LIMIT 2',
      [id],
    );
    expect(h.map((x) => `${x.from_status}>${x.to_status}`)).toEqual(['DISPUTED>SCHEDULED', 'SCHEDULED>DISPUTED']);
    expect(h[0]!.changed_by).toBe(adminId);
    expect((await fx.notes(donor.id, id)).at(-1)).toMatchObject({ type: 'complaint_updated' });
    const log = await db.query('SELECT action FROM admin_actions WHERE entity_id = $1 ORDER BY id', [c.id]);
    expect(log.map((r) => r.action)).toEqual(['complaint.start_review', 'complaint.resolve']);
  });

  it('resolving with "cancel" cancels the donation', async () => {
    const id = await scheduled();
    const c = await complaints.create(db, asNgo(ngo), { donationId: id, type: 'behaviour', description: 'Donor was abusive on the phone.' });
    expect(c.raisedByRole).toBe('ngo');
    await complaints.adminAct(db, adminId, c.id, { action: 'resolve', note: 'Cancelled after review.', outcome: 'cancel' });
    expect(await fx.status(id)).toBe('CANCELLED');
    const req = await db.query("SELECT status FROM collection_requests WHERE donation_id = $1 AND org_id = $2", [id, ngo.orgId]);
    expect(req[0]!.status).toBe('cancelled');
  });

  it('dismissing restores by default; complaints on finished donations do not change status', async () => {
    const id = await scheduled();
    const c = await complaints.create(db, asDonor(donor), { donationId: id, type: 'other', description: 'Just wanted to flag a delay.' });
    await complaints.adminAct(db, adminId, c.id, { action: 'dismiss', note: 'Delay was within the slot.', outcome: undefined });
    expect(await fx.status(id)).toBe('SCHEDULED');

    await ngoService.markCollected(db, ngo.userId, id, null);
    await ngoService.markDistributed(db, ngo.userId, id, null, 4);
    const later = await complaints.create(db, asDonor(donor), { donationId: id, type: 'item_mismatch', description: 'They counted 4 bags, I gave 5.' });
    expect(later.previousDonationStatus).toBeNull();
    expect(await fx.status(id)).toBe('DISTRIBUTED');
    await complaints.adminAct(db, adminId, later.id, { action: 'resolve', note: 'Count corrected.', outcome: 'restore' });
    expect(await fx.status(id)).toBe('DISTRIBUTED');
  });

  it('one open complaint per donation per user; both parties’ complaints close together', async () => {
    const id = await scheduled();
    const first = await complaints.create(db, asDonor(donor), { donationId: id, type: 'no_show', description: 'Nobody came, twice now.' });
    await rejects(complaints.create(db, asDonor(donor), { donationId: id, type: 'other', description: 'Second report on the same thing.' }), 409, 'COMPLAINT_EXISTS');
    const second = await complaints.create(db, asNgo(ngo), { donationId: id, type: 'other', description: 'We came; nobody answered the door.' });
    expect(second.previousDonationStatus).toBe('SCHEDULED'); // copied from the first
    await complaints.adminAct(db, adminId, first.id, { action: 'resolve', note: 'Both sides heard; rebooked.', outcome: 'restore' });
    expect((await complaints.byId(db, second.id))!.status).toBe('resolved');
    expect(await fx.status(id)).toBe('SCHEDULED');
    // A new complaint is allowed after the old one closed.
    await complaints.create(db, asDonor(donor), { donationId: id, type: 'no_show', description: 'Missed again after rebooking.' });
    expect(await fx.status(id)).toBe('DISPUTED');
  });

  it('only parties to the donation can complain, and not on drafts', async () => {
    const id = await scheduled();
    await rejects(complaints.create(db, asDonor(donor2), { donationId: id, type: 'other', description: 'Not my donation at all.' }), 404);
    await rejects(complaints.create(db, asNgo(ngo2), { donationId: id, type: 'other', description: 'Not our donation at all.' }), 404);
    const draft = await fx.draft(donor);
    await rejects(complaints.create(db, asDonor(donor), { donationId: draft, type: 'other', description: 'Draft complaint attempt.' }), 409, 'NOT_SENT');
  });

  it('only an admin can restore or cancel a disputed donation, and only to its previous status', async () => {
    const id = await scheduled();
    await complaints.create(db, asDonor(donor), { donationId: id, type: 'no_show', description: 'Nobody came at all today.' });
    await rejects(transitionDonation(db, id, 'SCHEDULED', donor.actor, { restoreTo: 'SCHEDULED' }), 403);
    await rejects(transitionDonation(db, id, 'ACCEPTED', admin, { reason: 'Wrong one', restoreTo: 'SCHEDULED' }), 409, 'RESTORE_MISMATCH');
    await rejects(transitionDonation(db, id, 'DISTRIBUTED', admin, { reason: 'Nope nope' }), 409, 'INVALID_TRANSITION');
  });
});

// ── Admin authorization (real HTTP stack) ──────────────────────────────────

describe('admin routes are admin-only', () => {
  const env = { DATABASE_URL, JWT_SECRET: process.env.JWT_SECRET, CORS_ORIGINS: 'http://localhost:5173' };
  const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} } as unknown as ExecutionContext;
  const uuid = '00000000-0000-4000-8000-000000000000';
  const routes: [string, string][] = [
    ['GET', '/admin/stats'],
    ['GET', '/admin/organizations'],
    ['GET', `/admin/organizations/${uuid}`],
    ['PATCH', `/admin/organizations/${uuid}/verify`],
    ['PATCH', `/admin/organizations/${uuid}/suspend`],
    ['PATCH', `/admin/organizations/${uuid}/unsuspend`],
    ['GET', '/admin/donations'],
    ['GET', `/admin/donations/${uuid}`],
    ['PATCH', `/admin/donations/${uuid}/clear-flag`],
    ['GET', '/admin/donors'],
    ['GET', '/admin/complaints'],
    ['GET', `/admin/complaints/${uuid}`],
    ['PATCH', `/admin/complaints/${uuid}`],
    ['GET', '/admin/categories'],
    ['POST', '/admin/categories'],
    ['PATCH', '/admin/categories/reorder'],
    ['PUT', '/admin/categories/1'],
    ['PATCH', '/admin/categories/1/active'],
    ['DELETE', '/admin/categories/1'],
    ['GET', '/admin/kpis'],
    ['GET', '/admin/kpis/timeseries'],
    ['GET', '/admin/kpis/breakdowns'],
    ['GET', '/admin/reports/donations.csv'],
    ['GET', '/admin/reports/organizations.csv'],
    ['GET', '/admin/reports/kpis.csv'],
  ];

  it.each(['donor', 'ngo'] as const)('%s gets 403 on every admin route; no token gets 401', async (role) => {
    const config = loadConfig(env);
    const userId = role === 'donor' ? donor.id : ngo.userId;
    const { token } = await issueToken(config, { id: userId, role });
    for (const [method, path] of routes) {
      const res = await app.fetch(
        new Request(`http://local${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : '{}' }),
        env,
        ctx,
      );
      expect([method, path, res.status]).toEqual([method, path, 403]);
      const anon = await app.fetch(new Request(`http://local${path}`, { method }), env, ctx);
      expect([method, path, anon.status]).toEqual([method, path, 401]);
    }
  });

  it('an admin token gets through', async () => {
    const { token } = await issueToken(loadConfig(env), { id: adminId, role: 'admin' });
    const res = await app.fetch(new Request('http://local/admin/kpis', { headers: { Authorization: `Bearer ${token}` } }), env, ctx);
    expect(res.status).toBe(200);
  });
});

// ── KPI formulas against a hand-built fixture ─────────────────────────────

describe('KPI formulas', () => {
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  // The fixture backdates events by up to 21 h, so look at the last 3 India-time days.
  const from = new Date(Date.now() + 330 * 60_000 - 3 * 86_400_000).toISOString().slice(0, 10);
  let k: Awaited<ReturnType<typeof kpi.periodMetrics>>;
  let funnel: Awaited<ReturnType<typeof kpi.breakdowns>>['funnel'];

  beforeAll(async () => {
    // Own city so only this fixture counts: 3 donors (one gives twice) and 2 NGOs.
    const a = await fx.donor('KpiA', `${CITY}x`);
    const b = await fx.donor('KpiB', `${CITY}x`);
    const n1 = await fx.org('KpiOne', { city: `${CITY}x` });
    const n2 = await fx.org('KpiTwo', { city: `${CITY}x` });
    const collect = async (d: TestDonor, hours: number) => {
      const id = await fx.draft(d, [{ category: 'Men', quantity: 3 }]);
      await transitionDonation(db, id, 'REQUESTED', d.actor, { orgId: n1.orgId });
      await transitionDonation(db, id, 'ACCEPTED', n1.actor);
      const s = await slots.propose(db, d.actor, id, tomorrowSlot());
      await slots.accept(db, n1.actor, id, s);
      await transitionDonation(db, id, 'COLLECTED', n1.actor);
      // Make "first REQUESTED → COLLECTED" exactly `hours` long, and the NGO answer 2 h after the request.
      await db.query(`UPDATE status_history SET created_at = now() - make_interval(hours => $2) WHERE donation_id = $1 AND to_status = 'REQUESTED'`, [id, hours + 1]);
      await db.query(`UPDATE status_history SET created_at = now() - make_interval(hours => $2) WHERE donation_id = $1 AND to_status = 'ACCEPTED'`, [id, hours - 1]);
      await db.query(`UPDATE status_history SET created_at = now() - interval '1 hour' WHERE donation_id = $1 AND to_status = 'COLLECTED'`, [id]);
      return id;
    };
    const d1 = await collect(a, 10); // 10 h
    await collect(a, 20); // 20 h → donor A gave twice
    await transitionDonation(db, d1, 'DISTRIBUTED', n1.actor, { beneficiariesHelped: 5 });
    await donorService.rate(db, a.id, d1, 4, null);
    // Donor B: one request, rejected by NGO two, so it never gets past "requested".
    const r = await fx.draft(b, [{ category: 'Toys', quantity: 2 }]);
    await transitionDonation(db, r, 'REQUESTED', b.actor, { orgId: n2.orgId });
    await transitionDonation(db, r, 'REJECTED', n2.actor, { reason: 'No space now' });
    await db.query(`UPDATE status_history SET created_at = now() - interval '6 hours' WHERE donation_id = $1 AND to_status = 'REQUESTED'`, [r]);
    await db.query(`UPDATE status_history SET created_at = now() - interval '2 hours' WHERE donation_id = $1 AND to_status = 'REJECTED'`, [r]);

    k = await kpi.periodMetrics(db, { from, to: today }, `${CITY}x`);
    funnel = (await kpi.breakdowns(db, kpiQuery.parse({ from, to: today, city: `${CITY}x` }))).funnel;
  });

  it('counts donations and items by their own event dates', () => {
    expect(k.donations).toEqual({ created: 3, collected: 2, distributed: 1 });
    expect(k.items).toEqual({ created: 3 + 3 + 2, collected: 6, distributed: 3 });
  });
  it('repeat donation rate = donors with ≥ 2 / donors with ≥ 1', () => {
    expect(k.repeatDonationRate).toEqual({ rate: 0.5, repeatDonors: 1, donors: 2 });
  });
  it('collection time = first REQUESTED → COLLECTED (mean and median)', () => {
    expect(k.collectionTimeHours).toEqual({ mean: 15, median: 15, donations: 2 });
  });
  it('NGO response time and acceptance rate', () => {
    expect(k.responseTimeHours).toEqual({ mean: 2.67, median: 2, responses: 3 }); // 2 h, 2 h, 4 h
    expect(k.acceptanceRate).toEqual({ rate: 0.67, accepted: 2, rejected: 1 });
  });
  it('average satisfaction and distribution', () => {
    expect(k.satisfaction.average).toBe(4);
    expect(k.satisfaction.distribution).toEqual({ '1': 0, '2': 0, '3': 0, '4': 1, '5': 0 });
  });
  it('funnel counts and drop-off', () => {
    expect(funnel.map((s) => [s.stage, s.count])).toEqual([
      ['requested', 3],
      ['accepted', 2],
      ['scheduled', 2],
      ['collected', 2],
      ['distributed', 1],
    ]);
    expect(funnel[1]!.dropOff).toBe(0.33);
    expect(funnel[4]!.dropOff).toBe(0.5);
  });
});

// ── Categories ─────────────────────────────────────────────────────────────

describe('category rules', () => {
  it('deactivated categories leave new donations and the public tree, old donations keep them, in-use ones cannot be deleted', async () => {
    const parent = (await db.query<{ id: number }>(`SELECT id FROM categories WHERE name = 'Household Items' AND parent_id IS NULL`))[0]!.id;
    const id = await categories.create(db, adminId, { name: `Lamps ${fx.run}`, parentId: parent, description: null });
    const used = await fx.draft(donor, [{ category: `Lamps ${fx.run}`, quantity: 2 }]);
    await categories.setActive(db, adminId, id, false);

    const tree = await categoriesRepo.tree(db);
    expect(tree.flatMap((c) => c.children).some((c) => c.id === id)).toBe(false);
    await rejects(donorService.create(db, donor.id, { items: [{ categoryId: id, quantity: 1, condition: 'good', notes: null }], pickupAddressId: null, preferredNote: null }), 422);
    const old = await donorService.detail(db, donor.id, used);
    expect(old.donation.items[0]!.categoryName).toBe(`Lamps ${fx.run}`);
    await rejects(categories.remove(db, adminId, id), 409, 'CATEGORY_IN_USE');

    const unused = await categories.create(db, adminId, { name: `Spare ${fx.run}`, parentId: parent, description: null });
    await categories.remove(db, adminId, unused);
    expect((await db.query('SELECT 1 FROM categories WHERE id = $1', [unused])).length).toBe(0);
    await db.query('DELETE FROM donations WHERE id = $1', [used]);
    await categories.remove(db, adminId, id);
  });

  it('a subcategory cannot be activated under an inactive parent; names stay unique', async () => {
    const p = await categories.create(db, adminId, { name: `Group ${fx.run}`, parentId: null, description: null });
    const c = await categories.create(db, adminId, { name: `Child ${fx.run}`, parentId: p, description: null });
    await rejects(categories.create(db, adminId, { name: `Child ${fx.run}`, parentId: p, description: null }), 422);
    await categories.setActive(db, adminId, p, false);
    expect((await db.query<{ active: boolean }>('SELECT active FROM categories WHERE id = $1', [c]))[0]!.active).toBe(false);
    await rejects(categories.setActive(db, adminId, c, true), 409, 'PARENT_INACTIVE');
    await categories.remove(db, adminId, c);
    await categories.remove(db, adminId, p);
  });
});

// ── Suspension ─────────────────────────────────────────────────────────────

describe('suspension', () => {
  it('blocks new requests and forward moves, flags active donations, notifies; unsuspend clears flags', async () => {
    const org = await fx.org('Susp', { city: CITY });
    const active = await scheduled(donor, org);
    await monitor.setSuspended(db, adminId, org.orgId, true, 'Several no-show complaints this month.');

    const flagged = await db.query<{ flagged_at: Date | null }>('SELECT flagged_at FROM donations WHERE id = $1', [active]);
    expect(flagged[0]!.flagged_at).not.toBeNull();
    expect((await monitor.listDonations(db, adminDonationsQuery.parse({ flagged: 'true' }))).items.some((d) => d.id === active)).toBe(true);
    const fresh = await fx.draft(donor);
    await rejects(transitionDonation(db, fresh, 'REQUESTED', donor.actor, { orgId: org.orgId }), 422);
    await rejects(transitionDonation(db, active, 'COLLECTED', org.actor), 409, 'ORG_NOT_ACTIVE');
    const n = await db.query("SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'org_suspended'", [org.userId]);
    expect(n.length).toBe(1);
    await rejects(monitor.setSuspended(db, adminId, org.orgId, true, 'Again, for no reason.'), 409);

    await monitor.setSuspended(db, adminId, org.orgId, false, 'Reviewed and cleared by the team.');
    expect((await db.query<{ flagged_at: Date | null }>('SELECT flagged_at FROM donations WHERE id = $1', [active]))[0]!.flagged_at).toBeNull();
    await transitionDonation(db, active, 'COLLECTED', org.actor);
    const log = await db.query('SELECT action FROM admin_actions WHERE entity_id = $1 ORDER BY id', [org.orgId]);
    expect(log.map((r) => r.action)).toEqual(['organization.suspend', 'organization.unsuspend']);
  });
});

// ── CSV ────────────────────────────────────────────────────────────────────

describe('CSV safety', () => {
  it('escapes formula injection in reports', async () => {
    const evil = await fx.org('=HYPERLINK("http://evil.example","x")', { city: `${CITY}csv` });
    void evil;
    // Reports get their own connection and close it when the stream ends.
    const text = await new Response(reports.organizationsCsv(createDb(DATABASE_URL), { city: `${CITY}csv` })).text();
    const line = text.split('\r\n').find((l) => l.includes('HYPERLINK'))!;
    expect(line).toContain(`"'=HYPERLINK(""http://evil.example"",""x"") Org`);
    expect(csvCell('+SUM(A1)')).toBe("'+SUM(A1)");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('-1+1')).toBe("'-1+1");
    expect(csvCell('\tTAB')).toBe("'\tTAB");
  });

  it('history CSV of one user never includes another user’s donations', async () => {
    const mine = await donorService.historyCsv(db, donor2.id, 'donor', historyQuery.parse({}));
    const theirs = await db.query<{ id: string }>('SELECT id FROM donations WHERE donor_id = $1 LIMIT 5', [donor.id]);
    for (const t of theirs) expect(mine).not.toContain(t.id);
  });
});


// ── Performance ────────────────────────────────────────────────────────────

describe('dashboard performance with the demo dataset', () => {
  beforeAll(async () => {
    const c = new pg.Client({ connectionString: DATABASE_URL });
    await c.connect();
    await generateDemoDataset(c, { quiet: true }); // no-op if already loaded
    await c.end();
  }, 60_000);

  it('KPIs, time series, breakdowns and the donations monitor each answer in under 3 seconds', async () => {
    const timed = async (label: string, fn: () => Promise<unknown>) => {
      const t = performance.now();
      await fn();
      const ms = performance.now() - t;
      expect([label, ms < 3000]).toEqual([label, true]);
      return ms;
    };
    const q = kpiQuery.parse({});
    const times = {
      kpis: await timed('kpis', () => kpi.kpis(db, q)),
      timeseries: await timed('timeseries', () => kpi.timeseries(db, timeseriesQuery.parse({ interval: 'week' }))),
      breakdowns: await timed('breakdowns', () => kpi.breakdowns(db, q)),
      donations: await timed('donations', () => monitor.listDonations(db, adminDonationsQuery.parse({}))),
    };
    const demo = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM donations WHERE demo_dataset');
    expect(demo[0]!.n).toBeGreaterThanOrEqual(250);
    console.log('dashboard timings (ms):', Object.fromEntries(Object.entries(times).map(([k, v]) => [k, Math.round(v)])));
  }, 30_000);
});
