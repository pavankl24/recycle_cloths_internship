import { Hono } from 'hono';
import { uuidParamOrNotFound, validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { cancelSchema, donationSchema, donorListQuery, requestSchema } from '../schemas/donations';
import { declineSlotSchema, historyQuery, ratingSchema, rescheduleSchema, slotSchema } from '../schemas/scheduling';
import { userActor } from '../services/donationStateMachine';
import * as service from '../services/donations.service';
import * as slots from '../services/slots.service';
import type { AppEnv } from '../types';

/**
 * /donations
 *  - Donor only: the donor's own donations, history, rating.
 *  - Donor or NGO: pickup slots (/:id/slots…, /:id/reschedule). The NGO must
 *    be the organization the donation is with; anyone else gets 404.
 * Status only changes through the donation state machine.
 * Guards are per route (not "*") because both roles share this prefix.
 */
export const donationRoutes = new Hono<AppEnv>();

const donor = [requireRole('donor'), limitWrites('donations')] as const;
const party = [requireRole('donor', 'ngo'), limitWrites('donations')] as const;

const idParam = (id: string | undefined) => uuidParamOrNotFound(id, 'Donation not found.');

donationRoutes.post('/', ...donor, validate('json', donationSchema), async (c) => {
  return c.json(await service.create(c.var.db, c.var.auth.sub, c.req.valid('json')), 201);
});

donationRoutes.get('/', ...donor, validate('query', donorListQuery), async (c) => {
  return c.json(await service.list(c.var.db, c.var.auth.sub, c.req.valid('query')));
});

// History before "/:id" so the word is never read as an id.
donationRoutes.get('/history', ...donor, validate('query', historyQuery), async (c) => {
  return c.json(await service.history(c.var.db, c.var.auth.sub, c.req.valid('query')));
});

donationRoutes.get('/history/export.csv', ...donor, validate('query', historyQuery), async (c) => {
  const csv = await service.historyCsv(c.var.db, c.var.auth.sub, 'donor', c.req.valid('query'));
  return c.body(csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="my-donations-${new Date().toISOString().slice(0, 10)}.csv"`,
    'Cache-Control': 'private, no-store',
  });
});

donationRoutes.get('/:id', ...donor, async (c) => {
  return c.json(await service.detail(c.var.db, c.var.auth.sub, idParam(c.req.param('id'))));
});

donationRoutes.put('/:id', ...donor, validate('json', donationSchema), async (c) => {
  return c.json(await service.update(c.var.db, c.var.auth.sub, idParam(c.req.param('id')), c.req.valid('json')));
});

donationRoutes.delete('/:id', ...donor, async (c) => {
  await service.remove(c.var.db, c.var.auth.sub, idParam(c.req.param('id')));
  return c.json({ deleted: true });
});

donationRoutes.post('/:id/request', ...donor, validate('json', requestSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  const { orgId } = c.req.valid('json');
  return c.json(await service.sendRequest(c.var.db, c.var.auth.sub, id, orgId, c.var.config.requestExpiryDays));
});

donationRoutes.post('/:id/cancel', ...donor, validate('json', cancelSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  return c.json(await service.cancel(c.var.db, c.var.auth.sub, id, c.req.valid('json').reason));
});

donationRoutes.post('/:id/rating', ...donor, validate('json', ratingSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  const { score, comment } = c.req.valid('json');
  return c.json(await service.rate(c.var.db, c.var.auth.sub, id, score, comment), 201);
});

// ── Pickup scheduling (donor or the NGO) ────────────────────────────────────

donationRoutes.post('/:id/slots', ...party, validate('json', slotSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  const slotId = await slots.propose(c.var.db, userActor(c.var.auth), id, c.req.valid('json'));
  return c.json({ slotId }, 201);
});

donationRoutes.post('/:id/reschedule', ...party, validate('json', rescheduleSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  const { reason, ...slot } = c.req.valid('json');
  const slotId = await slots.propose(c.var.db, userActor(c.var.auth), id, slot, { reason });
  return c.json({ slotId }, 201);
});

donationRoutes.post('/:id/slots/:slotId/accept', ...party, async (c) => {
  const id = idParam(c.req.param('id'));
  const slotId = uuidParamOrNotFound(c.req.param('slotId'), 'Proposed time not found.');
  await slots.accept(c.var.db, userActor(c.var.auth), id, slotId);
  return c.json({ accepted: true });
});

donationRoutes.post('/:id/slots/:slotId/decline', ...party, validate('json', declineSlotSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  const slotId = uuidParamOrNotFound(c.req.param('slotId'), 'Proposed time not found.');
  await slots.decline(c.var.db, userActor(c.var.auth), id, slotId, c.req.valid('json').reason);
  return c.json({ declined: true });
});
