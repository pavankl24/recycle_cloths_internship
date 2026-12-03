import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { createComplaintSchema } from '../schemas/admin';
import * as complaints from '../services/complaints.service';
import type { AppEnv } from '../types';

/** /complaints: donors and NGOs report a problem on a donation they're part of. */
export const complaintRoutes = new Hono<AppEnv>();

complaintRoutes.use('*', requireRole('donor', 'ngo'), limitWrites('complaints'));

complaintRoutes.post('/', validate('json', createComplaintSchema), async (c) => {
  const auth = c.var.auth as { sub: string; role: 'donor' | 'ngo' };
  return c.json({ complaint: await complaints.create(c.var.db, auth, c.req.valid('json')) }, 201);
});

complaintRoutes.get('/mine', async (c) => c.json(await complaints.mine(c.var.db, c.var.auth.sub)));
