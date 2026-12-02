import { Hono } from 'hono';
import { uuidParamOrNotFound, validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { addressSchema } from '../schemas/addresses';
import * as service from '../services/addresses.service';
import type { AppEnv } from '../types';

/** Donor address book. Every handler is scoped to the caller's own addresses. */
export const addressRoutes = new Hono<AppEnv>();

addressRoutes.use('*', requireRole('donor'), limitWrites('addresses'));

addressRoutes.get('/', async (c) => {
  return c.json({ addresses: await service.list(c.var.db, c.var.auth.sub) });
});

addressRoutes.post('/', validate('json', addressSchema), async (c) => {
  const address = await service.create(c.var.db, c.var.auth.sub, c.req.valid('json'));
  return c.json({ address }, 201);
});

addressRoutes.put('/:id', validate('json', addressSchema), async (c) => {
  const id = uuidParamOrNotFound(c.req.param('id'), 'Address not found.');
  const address = await service.update(c.var.db, c.var.auth.sub, id, c.req.valid('json'));
  return c.json({ address });
});

addressRoutes.patch('/:id/default', async (c) => {
  const id = uuidParamOrNotFound(c.req.param('id'), 'Address not found.');
  const address = await service.makeDefault(c.var.db, c.var.auth.sub, id);
  return c.json({ address });
});

addressRoutes.delete('/:id', async (c) => {
  const id = uuidParamOrNotFound(c.req.param('id'), 'Address not found.');
  const result = await service.remove(c.var.db, c.var.auth.sub, id);
  return c.json({ deleted: true, ...result });
});
