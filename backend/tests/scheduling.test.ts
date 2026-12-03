/** Phase 4: scheduling, collection, distribution, ratings, jobs, history and privacy. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../src/db/client';
import * as donationsRepo from '../src/db/donations.repo';
import * as pickupsRepo from '../src/db/pickups.repo';
import { csvCell } from '../src/lib/csv';
import { validateSlot } from '../src/lib/slotRules';
import { historyQuery } from '../src/schemas/scheduling';
import { SYSTEM, transitionDonation } from '../src/services/donationStateMachine';
import * as donorService from '../src/services/donations.service';
import * as jobs from '../src/services/jobs.service';
import * as ngoService from '../src/services/ngoRequests.service';
import * as slots from '../src/services/slots.service';
import { DATABASE_URL, Fixture, istSlot, tomorrowSlot, type TestDonor, type TestOrg } from './fixtures';

const fx = new Fixture();
const db = fx.db;
let donor: TestDonor;
let otherDonor: TestDonor;
let ngo: TestOrg;
let ngo2: TestOrg;

beforeAll(async () => {
  donor = await fx.donor('Asha');
  otherDonor = await fx.donor('Ravi');
  ngo = await fx.org('Helping');
  ngo2 = await fx.org('Second');
});
afterAll(() => fx.cleanup());

const rejects = (p: Promise<unknown>, status: number, code?: string) =>
  expect(p).rejects.toMatchObject(code ? { status, code } : { status });

/** A donation accepted by `ngo`. */
async function accepted(): Promise<string> {
  const id = await fx.draft(donor);
  await transitionDonation(db, id, 'REQUESTED', donor.actor, { orgId: ngo.orgId });
  await transitionDonation(db, id, 'ACCEPTED', ngo.actor);
  return id;
}
async function scheduled(): Promise<string> {
  const id = await accepted();
  const slotId = await slots.propose(db, donor.actor, id, tomorrowSlot());
  await slots.accept(db, ngo.actor, id, slotId);
  return id;
}

// ── Slot rules ─────────────────────────────────────────────────────────────

describe('slot rules', () => {
  // Fixed "now": 2026-12-03 09:00 IST (03:30 UTC).
  const now = new Date('2026-12-03T03:30:00Z');
  const at = (ist: string) => new Date(`${ist}+05:30`);
  const check = (s: string, e: string) => validateSlot(at(s), at(e), now).map((i) => i.message);

  it('accepts a normal 2-hour window tomorrow morning', () => {
    expect(check('2026-12-04T10:00:00', '2026-12-04T12:00:00')).toEqual([]);
  });
  it('rejects a time in the past', () => {
    expect(check('2026-12-02T10:00:00', '2026-12-02T12:00:00')).toContain('Pick a time at least 2 hours from now.');
  });
  it('rejects less than 2 hours ahead', () => {
    expect(check('2026-12-03T10:30:00', '2026-12-03T12:00:00')).toContain('Pick a time at least 2 hours from now.');
    expect(check('2026-12-03T11:00:00', '2026-12-03T13:00:00')).toEqual([]); // exactly 2 h is fine
  });
  it('rejects more than 14 days ahead', () => {
    expect(check('2026-12-18T10:00:00', '2026-12-18T12:00:00')).toContain('Pick a date within the next 14 days.');
    expect(check('2026-12-17T08:00:00', '2026-12-17T10:00:00')).toEqual([]);
  });
  it('rejects a start outside 08:00–20:00 IST', () => {
    expect(check('2026-12-04T07:30:00', '2026-12-04T09:00:00')).toContain('Pickups start between 8:00 am and 8:00 pm (India time).');
    expect(check('2026-12-04T20:30:00', '2026-12-04T22:00:00')).toContain('Pickups start between 8:00 am and 8:00 pm (India time).');
    expect(check('2026-12-04T20:00:00', '2026-12-04T22:00:00')).toEqual([]);
  });
  it('rejects windows shorter than 1 hour or longer than 4 hours', () => {
    expect(check('2026-12-04T10:00:00', '2026-12-04T10:30:00')).toContain('A pickup window must be 1 to 4 hours long.');
    expect(check('2026-12-04T10:00:00', '2026-12-04T14:30:00')).toContain('A pickup window must be 1 to 4 hours long.');
    expect(check('2026-12-04T10:00:00', '2026-12-04T14:00:00')).toEqual([]);
  });
  it('rejects a window that ends the next day', () => {
    expect(check('2026-12-04T20:00:00', '2026-12-05T00:00:00')).toContain('The pickup window must end on the same day it starts.');
  });
  it('rejects end before start', () => {
    expect(check('2026-12-04T12:00:00', '2026-12-04T10:00:00')).toContain('A pickup window must be 1 to 4 hours long.');
  });
  it('the API refuses an invalid slot with 422', async () => {
    const id = await accepted();
    await rejects(slots.propose(db, donor.actor, id, istSlot(1, 6)), 422, 'VALIDATION_ERROR');
  });
});

// ── New transitions ────────────────────────────────────────────────────────

describe('scheduling transitions', () => {
  it('ACCEPTED → SCHEDULED when the NGO accepts the donor’s proposal', async () => {
    const id = await accepted();
    const s = tomorrowSlot();
    const slotId = await slots.propose(db, donor.actor, id, s);
    expect((await fx.notes(ngo.userId, id)).map((n) => n.type)).toContain('slot_proposed');
    await slots.accept(db, ngo.actor, id, slotId);
    const d = (await db.query<{ status: string; scheduled_start: Date }>('SELECT status, scheduled_start FROM donations WHERE id = $1', [id]))[0]!;
    expect(d.status).toBe('SCHEDULED');
    expect(d.scheduled_start.toISOString()).toBe(s.slotStart);
    expect((await fx.notes(donor.id, id)).at(-1)).toMatchObject({ type: 'slot_accepted', link: `/donor/donations/${id}`, donation_id: id });
  });

  it('ACCEPTED → SCHEDULED when the donor accepts the NGO’s proposal', async () => {
    const id = await accepted();
    const slotId = await slots.propose(db, ngo.actor, id, istSlot(2, 14, 3));
    await slots.accept(db, donor.actor, id, slotId);
    expect(await fx.status(id)).toBe('SCHEDULED');
  });

  it('only the other party can accept; outsiders get 404', async () => {
    const id = await accepted();
    const slotId = await slots.propose(db, donor.actor, id, tomorrowSlot());
    await rejects(slots.accept(db, donor.actor, id, slotId), 403);
    await rejects(slots.accept(db, ngo2.actor, id, slotId), 404);
    await rejects(slots.accept(db, otherDonor.actor, id, slotId), 404);
    expect(await fx.status(id)).toBe('ACCEPTED');
  });

  it('proposing again supersedes the pending proposal (one pending at a time)', async () => {
    const id = await accepted();
    const first = await slots.propose(db, donor.actor, id, tomorrowSlot());
    await slots.propose(db, ngo.actor, id, istSlot(2, 9));
    const rows = await db.query<{ id: string; status: string }>('SELECT id, status FROM slot_proposals WHERE donation_id = $1 ORDER BY created_at', [id]);
    expect(rows.map((r) => r.status)).toEqual(['superseded', 'pending']);
    await rejects(slots.accept(db, ngo.actor, id, first), 409, 'SLOT_NOT_PENDING');
  });

  it('declining needs no status change and tells the proposer', async () => {
    const id = await accepted();
    const slotId = await slots.propose(db, donor.actor, id, tomorrowSlot());
    await slots.decline(db, ngo.actor, id, slotId, 'Our van is booked that day');
    expect(await fx.status(id)).toBe('ACCEPTED');
    expect((await fx.notes(donor.id, id)).at(-1)).toMatchObject({ type: 'slot_declined' });
  });

  it('slots can only be proposed once accepted, and not again once scheduled', async () => {
    const d = await fx.draft(donor);
    await transitionDonation(db, d, 'REQUESTED', donor.actor, { orgId: ngo.orgId });
    await rejects(slots.propose(db, donor.actor, d, tomorrowSlot()), 409, 'NOT_ACCEPTED');
    const s = await scheduled();
    await rejects(slots.propose(db, donor.actor, s, istSlot(3, 10)), 409, 'ALREADY_SCHEDULED');
  });

  it('SCHEDULED → COLLECTED → DISTRIBUTED by the NGO only', async () => {
    const id = await scheduled();
    await rejects(transitionDonation(db, id, 'COLLECTED', donor.actor), 403);
    await rejects(transitionDonation(db, id, 'COLLECTED', ngo2.actor), 404);
    await rejects(transitionDonation(db, id, 'DISTRIBUTED', ngo.actor), 409, 'INVALID_TRANSITION');
    await ngoService.markCollected(db, ngo.userId, id, 'All bags picked up');
    await rejects(transitionDonation(db, id, 'DISTRIBUTED', donor.actor), 403);
    await ngoService.markDistributed(db, ngo.userId, id, 'Given at the winter drive', 12);
    const d = (await db.query('SELECT status, collected_note, beneficiaries_helped, distributed_at FROM donations WHERE id = $1', [id]))[0]!;
    expect(d).toMatchObject({ status: 'DISTRIBUTED', collected_note: 'All bags picked up', beneficiaries_helped: 12 });
    expect((await fx.notes(donor.id, id)).map((n) => n.type)).toEqual(expect.arrayContaining(['collected', 'distributed']));
  });

  it('SCHEDULED → CANCELLED by the donor needs a reason', async () => {
    const id = await scheduled();
    await rejects(transitionDonation(db, id, 'CANCELLED', donor.actor), 422);
    await transitionDonation(db, id, 'CANCELLED', donor.actor, { reason: 'Moved city' });
    expect(await fx.status(id)).toBe('CANCELLED');
    expect((await fx.notes(ngo.userId, id)).at(-1)).toMatchObject({ type: 'cancelled' });
  });

  it('NGO cancelling a scheduled pickup returns it to the donor as REJECTED, who can pick another NGO', async () => {
    const id = await scheduled();
    await rejects(ngoService.cancelPickup(db, ngo.userId, id, ''), 422);
    await ngoService.cancelPickup(db, ngo.userId, id, 'Our truck broke down');
    expect(await fx.status(id)).toBe('REJECTED');
    await transitionDonation(db, id, 'REQUESTED', donor.actor, { orgId: ngo2.orgId });
    const d = (await db.query('SELECT status, scheduled_start, reschedule_count FROM donations WHERE id = $1', [id]))[0]!;
    expect(d).toMatchObject({ status: 'REQUESTED', scheduled_start: null, reschedule_count: 0 });
  });

  it('ACCEPTED and SCHEDULED donations never expire', async () => {
    const a = await accepted();
    const s = await scheduled();
    for (const id of [a, s]) await rejects(transitionDonation(db, id, 'EXPIRED', SYSTEM), 409, 'INVALID_TRANSITION');
  });
});

// ── Rescheduling ───────────────────────────────────────────────────────────

describe('rescheduling', () => {
  it('keeps the old slot until the new one is accepted, and stops after 3', async () => {
    const id = await scheduled();
    const original = (await db.query<{ scheduled_start: Date }>('SELECT scheduled_start FROM donations WHERE id = $1', [id]))[0]!.scheduled_start;
    for (let i = 1; i <= 3; i++) {
      const slotId = await slots.propose(db, i % 2 ? ngo.actor : donor.actor, id, istSlot(1 + i, 11), { reason: `Clash number ${i}` });
      const before = (await db.query<{ scheduled_start: Date; status: string }>('SELECT scheduled_start, status FROM donations WHERE id = $1', [id]))[0]!;
      expect(before.status).toBe('SCHEDULED');
      if (i === 1) expect(before.scheduled_start.toISOString()).toBe(original.toISOString());
      await slots.accept(db, i % 2 ? donor.actor : ngo.actor, id, slotId);
    }
    const after = (await db.query<{ reschedule_count: number; scheduled_start: Date }>('SELECT reschedule_count, scheduled_start FROM donations WHERE id = $1', [id]))[0]!;
    expect(after.reschedule_count).toBe(3);
    expect(after.scheduled_start.toISOString()).toBe(istSlot(4, 11).slotStart);
    await rejects(slots.propose(db, donor.actor, id, istSlot(6, 11), { reason: 'Once more' }), 409, 'RESCHEDULE_LIMIT');
    expect((await fx.notes(donor.id, id)).map((n) => n.type)).toContain('rescheduled');
  });

  it('only scheduled pickups can be rescheduled', async () => {
    const id = await accepted();
    await rejects(slots.propose(db, donor.actor, id, tomorrowSlot(), { reason: 'Need to move it' }), 409, 'NOT_SCHEDULED');
  });
});

// ── Races ──────────────────────────────────────────────────────────────────

describe('races', () => {
  it('two simultaneous accepts of the same proposal: exactly one succeeds', async () => {
    const id = await accepted();
    const slotId = await slots.propose(db, donor.actor, id, tomorrowSlot());
    const a = createDb(DATABASE_URL);
    const b = createDb(DATABASE_URL);
    try {
      const results = await Promise.allSettled([slots.accept(a, ngo.actor, id, slotId), slots.accept(b, ngo.actor, id, slotId)]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
    } finally {
      await Promise.all([a.close(), b.close()]);
    }
    const hist = await db.query("SELECT 1 FROM status_history WHERE donation_id = $1 AND to_status = 'SCHEDULED'", [id]);
    expect(hist).toHaveLength(1);
  });
});

// ── Ratings ────────────────────────────────────────────────────────────────

describe('ratings', () => {
  it('only after DISTRIBUTED, only once, only by the donor', async () => {
    const id = await scheduled();
    await rejects(donorService.rate(db, donor.id, id, 5, null), 409, 'NOT_DISTRIBUTED');
    await ngoService.markCollected(db, ngo.userId, id, null);
    await ngoService.markDistributed(db, ngo.userId, id, null, null);
    await rejects(donorService.rate(db, otherDonor.id, id, 4, null), 404);
    const res = await donorService.rate(db, donor.id, id, 5, 'Smooth pickup');
    expect(res.donation.rating).toMatchObject({ score: 5, comment: 'Smooth pickup' });
    expect(res.donation.actions.rate).toBe(false);
    await rejects(donorService.rate(db, donor.id, id, 3, null), 409, 'ALREADY_RATED');
    expect((await fx.notes(ngo.userId, id)).at(-1)).toMatchObject({ type: 'rated' });
  });
});

// ── Jobs ───────────────────────────────────────────────────────────────────

describe('scheduled jobs are idempotent', () => {
  it('24-hour reminder goes to both parties once, even if the job runs twice', async () => {
    const id = await scheduled();
    await db.query(`UPDATE donations SET scheduled_start = now() + interval '3 hours', scheduled_end = now() + interval '5 hours' WHERE id = $1`, [id]);
    await jobs.sendPickupReminders(db);
    await jobs.sendPickupReminders(db);
    expect((await fx.notes(donor.id, id)).filter((n) => n.type === 'pickup_reminder')).toHaveLength(1);
    expect((await fx.notes(ngo.userId, id)).filter((n) => n.type === 'pickup_reminder')).toHaveLength(1);
  });

  it('a pickup more than 24 hours away gets no reminder yet', async () => {
    const id = await scheduled(); // tomorrow 10:00 IST may be < or > 24 h away; push it out
    await db.query(`UPDATE donations SET scheduled_start = now() + interval '30 hours', scheduled_end = now() + interval '32 hours' WHERE id = $1`, [id]);
    await jobs.sendPickupReminders(db);
    expect((await fx.notes(donor.id, id)).filter((n) => n.type === 'pickup_reminder')).toHaveLength(0);
  });

  it('missed-pickup alert fires once when the slot has passed without collection', async () => {
    const id = await scheduled();
    await db.query(`UPDATE donations SET scheduled_start = now() - interval '4 hours', scheduled_end = now() - interval '2 hours' WHERE id = $1`, [id]);
    await jobs.alertMissedPickups(db);
    await jobs.alertMissedPickups(db);
    expect((await fx.notes(donor.id, id)).filter((n) => n.type === 'pickup_missed')).toHaveLength(1);
    expect((await fx.notes(ngo.userId, id)).filter((n) => n.type === 'pickup_missed')).toHaveLength(1);
    expect(await fx.status(id)).toBe('SCHEDULED'); // never auto-expires
  });

  it('rating nudge two days after distribution, once, and not after rating', async () => {
    const id = await scheduled();
    await ngoService.markCollected(db, ngo.userId, id, null);
    await ngoService.markDistributed(db, ngo.userId, id, null, 3);
    await db.query(`UPDATE donations SET distributed_at = now() - interval '3 days' WHERE id = $1`, [id]);
    const rated = await scheduled();
    await ngoService.markCollected(db, ngo.userId, rated, null);
    await ngoService.markDistributed(db, ngo.userId, rated, null, null);
    await db.query(`UPDATE donations SET distributed_at = now() - interval '3 days' WHERE id = $1`, [rated]);
    await donorService.rate(db, donor.id, rated, 4, null);
    await jobs.nudgeRatings(db);
    await jobs.nudgeRatings(db);
    expect((await fx.notes(donor.id, id)).filter((n) => n.type === 'rate_us')).toHaveLength(1);
    expect((await fx.notes(donor.id, rated)).filter((n) => n.type === 'rate_us')).toHaveLength(0);
  });
});

// ── History ────────────────────────────────────────────────────────────────

describe('history', () => {
  let h: TestDonor;
  let hOrg: TestOrg;
  let hOrg2: TestOrg;
  const ids: Record<string, string> = {};
  const q = (params: Record<string, string> = {}) => historyQuery.parse(params);

  beforeAll(async () => {
    h = await fx.donor('Historian');
    hOrg = await fx.org('HistoryOne');
    hOrg2 = await fx.org('HistoryTwo');
    ids.draft = await fx.draft(h, [{ category: 'Toys', quantity: 3 }]);
    ids.requested = await fx.draft(h, [{ category: 'Men', quantity: 2 }]);
    await transitionDonation(db, ids.requested, 'REQUESTED', h.actor, { orgId: hOrg.orgId });
    ids.moved = await fx.draft(h, [{ category: 'Kitchenware', quantity: 4 }]);
    await transitionDonation(db, ids.moved, 'REQUESTED', h.actor, { orgId: hOrg.orgId });
    await transitionDonation(db, ids.moved, 'REJECTED', hOrg.actor, { reason: 'No space' });
    await transitionDonation(db, ids.moved, 'REQUESTED', h.actor, { orgId: hOrg2.orgId });
    await transitionDonation(db, ids.moved, 'ACCEPTED', hOrg2.actor);
    // Backdate one donation to test the date range.
    await db.query(`UPDATE donations SET created_at = '2026-01-15T06:00:00Z' WHERE id = $1`, [ids.draft]);
  });

  it('donor sees all their donations, newest first, with org names and item summaries', async () => {
    const res = await pickupsRepo.history(db, 'donor', h.id, q());
    expect(res.total).toBe(3);
    const moved = res.items.find((r) => r.id === ids.moved)!;
    expect(moved).toMatchObject({ status: 'ACCEPTED', counterpart: `HistoryTwo Org ${fx.run}`, itemsSummary: 'Kitchenware × 4' });
    expect(res.items.map((r) => r.id)).toEqual([ids.moved, ids.requested, ids.draft]);
  });

  it('filters by status, category (including parent), search and date range', async () => {
    expect((await pickupsRepo.history(db, 'donor', h.id, q({ status: 'requested' }))).items.map((r) => r.id)).toEqual([ids.requested]);
    expect((await pickupsRepo.history(db, 'donor', h.id, q({ status: 'DRAFT,ACCEPTED' }))).total).toBe(2);
    const household = await fx.categoryId('Household Items');
    expect((await pickupsRepo.history(db, 'donor', h.id, q({ category: String(household) }))).total).toBe(2); // Toys + Kitchenware
    expect((await pickupsRepo.history(db, 'donor', h.id, q({ search: 'kitchen' }))).items.map((r) => r.id)).toEqual([ids.moved]);
    expect((await pickupsRepo.history(db, 'donor', h.id, q({ search: 'HistoryTwo' }))).items.map((r) => r.id)).toEqual([ids.moved]);
    expect((await pickupsRepo.history(db, 'donor', h.id, q({ from: '2026-01-15', to: '2026-01-15' }))).items.map((r) => r.id)).toEqual([ids.draft]);
    expect((await pickupsRepo.history(db, 'donor', h.id, q({ to: '2026-01-14' }))).total).toBe(0);
    expect((await pickupsRepo.history(db, 'donor', h.id, q({ sort: 'oldest' }))).items[0]!.id).toBe(ids.draft);
  });

  it('NGO history shows how ITS request ended, not what happened elsewhere', async () => {
    const one = await pickupsRepo.history(db, 'ngo', hOrg.orgId, q());
    expect(one.items.map((r) => [r.id, r.status])).toEqual(
      expect.arrayContaining([
        [ids.moved, 'REJECTED'],
        [ids.requested, 'REQUESTED'],
      ]),
    );
    expect(one.total).toBe(2);
    expect(one.items.every((r) => r.counterpart === 'Historian')).toBe(true);
    const two = await pickupsRepo.history(db, 'ngo', hOrg2.orgId, q());
    expect(two.items.map((r) => [r.id, r.status])).toEqual([[ids.moved, 'ACCEPTED']]);
    expect((await pickupsRepo.history(db, 'ngo', hOrg.orgId, q({ status: 'REJECTED' }))).total).toBe(1);
  });

  it('CSV cells that could run as spreadsheet formulas are neutralised', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell('+91 98765')).toBe("'+91 98765");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('Kids, Toys')).toBe('"Kids, Toys"');
    expect(csvCell(-5)).toBe('-5');
  });

  it('CSV export contains only the caller’s rows', async () => {
    const csv = await donorService.historyCsv(db, h.id, 'donor', q());
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(4); // header + 3 donations
    expect(lines[0]).toContain('Donation ID,Status,Items');
    const other = await donorService.historyCsv(db, otherDonor.id, 'donor', q());
    expect(other).not.toContain(ids.moved);
  });
});

// ── Privacy ────────────────────────────────────────────────────────────────

describe('privacy of the pickup address', () => {
  it('hidden until ACCEPTED, shown to the accepting NGO only, hidden again after distribution', async () => {
    const id = await fx.draft(donor);
    await transitionDonation(db, id, 'REQUESTED', donor.actor, { orgId: ngo.orgId });
    let view = await donationsRepo.requestForOrg(db, ngo.orgId, id);
    expect(view!.contact).toBeNull();
    expect(JSON.stringify(view)).not.toContain('Private Lane');
    expect(await donationsRepo.requestForOrg(db, ngo2.orgId, id)).toBeNull();

    await transitionDonation(db, id, 'ACCEPTED', ngo.actor);
    view = await donationsRepo.requestForOrg(db, ngo.orgId, id);
    expect(view!.contact).toMatchObject({ phone: '+919000011122', address: { line1: '7, Private Lane' } });
    expect(await donationsRepo.requestForOrg(db, ngo2.orgId, id)).toBeNull();
    await rejects(ngoService.detail(db, ngo2.userId, id), 404);

    const slotId = await slots.propose(db, ngo.actor, id, tomorrowSlot());
    await slots.accept(db, donor.actor, id, slotId);
    expect((await donationsRepo.requestForOrg(db, ngo.orgId, id))!.contact).not.toBeNull();
    expect((await pickupsRepo.pickupsForOrg(db, ngo2.orgId)).some((p) => p.donationId === id)).toBe(false);
    expect((await pickupsRepo.pickupsForOrg(db, ngo.orgId)).find((p) => p.donationId === id)!.address!.line1).toBe('7, Private Lane');

    await ngoService.markCollected(db, ngo.userId, id, null);
    await ngoService.markDistributed(db, ngo.userId, id, null, null);
    expect((await donationsRepo.requestForOrg(db, ngo.orgId, id))!.contact).toBeNull();
  });

  it('an NGO that backed out loses access to the address', async () => {
    const id = await accepted();
    await ngoService.cancelPickup(db, ngo.userId, id, 'Cannot make it');
    const view = await donationsRepo.requestForOrg(db, ngo.orgId, id);
    expect(view!.contact).toBeNull();
    expect(view!.donationStatus).toBeNull();
  });
});
