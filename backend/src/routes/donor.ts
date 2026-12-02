import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { updateDonorProfileSchema } from '../schemas/donor';
import * as service from '../services/donor.service';
import type { AppEnv } from '../types';

export const donorRoutes = new Hono<AppEnv>();

donorRoutes.use('*', requireRole('donor'), limitWrites('donor'));

donorRoutes.get('/profile', async (c) => {
  return c.json({ profile: await service.getProfile(c.var.db, c.var.auth.sub) });
});

donorRoutes.put('/profile', validate('json', updateDonorProfileSchema), async (c) => {
  return c.json({ profile: await service.updateProfile(c.var.db, c.var.auth.sub, c.req.valid('json')) });
});
