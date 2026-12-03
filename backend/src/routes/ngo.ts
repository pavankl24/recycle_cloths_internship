import { Hono } from 'hono';
import { uuidParamOrNotFound, validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { acceptSchema, ngoListQuery, rejectSchema } from '../schemas/donations';
import { collectedSchema, distributedSchema, historyQuery, ngoCancelSchema } from '../schemas/scheduling';
import * as service from '../services/ngoRequests.service';
import type { AppEnv } from '../types';

/** /ngo: donation requests, pickups and history for the caller's own organization. */
export const ngoRoutes = new Hono<AppEnv>();

ngoRoutes.use('*', requireRole('ngo'), limitWrites('ngo'));

const idParam = (id: string | undefined) => uuidParamOrNotFound(id, 'Donation request not found.');

ngoRoutes.get('/requests', validate('query', ngoListQuery), async (c) => {
  return c.json(await service.inbox(c.var.db, c.var.auth.sub, c.req.valid('query')));
});

ngoRoutes.get('/requests/:donationId', async (c) => {
  return c.json(await service.detail(c.var.db, c.var.auth.sub, idParam(c.req.param('donationId'))));
});

ngoRoutes.post('/requests/:donationId/accept', validate('json', acceptSchema), async (c) => {
  const id = idParam(c.req.param('donationId'));
  return c.json(await service.accept(c.var.db, c.var.auth.sub, id, c.req.valid('json').note));
});

ngoRoutes.post('/requests/:donationId/reject', validate('json', rejectSchema), async (c) => {
  const id = idParam(c.req.param('donationId'));
  return c.json(await service.reject(c.var.db, c.var.auth.sub, id, c.req.valid('json').reason));
});

// ── Pickups ─────────────────────────────────────────────────────────────────

ngoRoutes.get('/pickups', async (c) => c.json(await service.upcomingPickups(c.var.db, c.var.auth.sub)));

ngoRoutes.post('/donations/:id/collected', validate('json', collectedSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  return c.json(await service.markCollected(c.var.db, c.var.auth.sub, id, c.req.valid('json').note));
});

ngoRoutes.post('/donations/:id/distributed', validate('json', distributedSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  const body = c.req.valid('json');
  const helped = body.beneficiariesHelped ?? body.beneficiaries_helped ?? null;
  return c.json(await service.markDistributed(c.var.db, c.var.auth.sub, id, body.note, helped));
});

/** Back out after accepting: the donation returns to the donor as REJECTED. */
ngoRoutes.post('/donations/:id/cancel', validate('json', ngoCancelSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  return c.json(await service.cancelPickup(c.var.db, c.var.auth.sub, id, c.req.valid('json').reason));
});

// ── History ─────────────────────────────────────────────────────────────────

ngoRoutes.get('/history', validate('query', historyQuery), async (c) => {
  return c.json(await service.history(c.var.db, c.var.auth.sub, c.req.valid('query')));
});

ngoRoutes.get('/history/export.csv', validate('query', historyQuery), async (c) => {
  const csv = await service.historyCsv(c.var.db, c.var.auth.sub, c.req.valid('query'));
  return c.body(csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="donation-history-${new Date().toISOString().slice(0, 10)}.csv"`,
    'Cache-Control': 'private, no-store',
  });
});
