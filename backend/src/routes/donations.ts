import { Hono } from 'hono';
import { uuidParamOrNotFound, validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { cancelSchema, donationSchema, donorListQuery, requestSchema } from '../schemas/donations';
import * as service from '../services/donations.service';
import type { AppEnv } from '../types';

/**
 * /donations: the donor's own donations.
 * Status only changes through POST /:id/request and POST /:id/cancel, which
 * both go through the donation state machine.
 */
export const donationRoutes = new Hono<AppEnv>();

donationRoutes.use('*', requireRole('donor'), limitWrites('donations'));

const idParam = (id: string | undefined) => uuidParamOrNotFound(id, 'Donation not found.');

donationRoutes.post('/', validate('json', donationSchema), async (c) => {
  return c.json(await service.create(c.var.db, c.var.auth.sub, c.req.valid('json')), 201);
});

donationRoutes.get('/', validate('query', donorListQuery), async (c) => {
  return c.json(await service.list(c.var.db, c.var.auth.sub, c.req.valid('query')));
});

donationRoutes.get('/:id', async (c) => {
  return c.json(await service.detail(c.var.db, c.var.auth.sub, idParam(c.req.param('id'))));
});

donationRoutes.put('/:id', validate('json', donationSchema), async (c) => {
  return c.json(await service.update(c.var.db, c.var.auth.sub, idParam(c.req.param('id')), c.req.valid('json')));
});

donationRoutes.delete('/:id', async (c) => {
  await service.remove(c.var.db, c.var.auth.sub, idParam(c.req.param('id')));
  return c.json({ deleted: true });
});

donationRoutes.post('/:id/request', validate('json', requestSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  const { orgId } = c.req.valid('json');
  return c.json(await service.sendRequest(c.var.db, c.var.auth.sub, id, orgId, c.var.config.requestExpiryDays));
});

donationRoutes.post('/:id/cancel', validate('json', cancelSchema), async (c) => {
  const id = idParam(c.req.param('id'));
  return c.json(await service.cancel(c.var.db, c.var.auth.sub, id, c.req.valid('json').reason));
});
