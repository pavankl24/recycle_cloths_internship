import { Hono } from 'hono';
import { uuidParamOrNotFound, validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { acceptSchema, ngoListQuery, rejectSchema } from '../schemas/donations';
import * as service from '../services/ngoRequests.service';
import type { AppEnv } from '../types';

/** /ngo/requests: donation requests sent to the caller's own organization. */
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
