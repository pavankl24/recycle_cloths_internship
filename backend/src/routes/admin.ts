import { Hono } from 'hono';
import * as stats from '../db/stats.repo';
import { uuidParamOrNotFound, validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { adminListQuery, verifySchema } from '../schemas/organizations';
import * as verification from '../services/verification.service';
import type { AppEnv } from '../types';

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use('*', requireRole('admin'), limitWrites('admin'));

adminRoutes.get('/stats', async (c) => c.json(await stats.adminStats(c.var.db)));

adminRoutes.get('/organizations', validate('query', adminListQuery), async (c) => {
  return c.json(await verification.queue(c.var.db, c.req.valid('query')));
});

adminRoutes.get('/organizations/:id', async (c) => {
  const id = uuidParamOrNotFound(c.req.param('id'), 'Organization not found.');
  return c.json(await verification.detail(c.var.db, id));
});

adminRoutes.patch('/organizations/:id/verify', validate('json', verifySchema), async (c) => {
  const id = uuidParamOrNotFound(c.req.param('id'), 'Organization not found.');
  return c.json(await verification.decide(c.var.db, c.var.auth.sub, id, c.req.valid('json')));
});
