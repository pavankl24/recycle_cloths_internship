import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { requireRole } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { deleteAccountSchema, updateDonorProfileSchema } from '../schemas/donor';
import * as account from '../services/account.service';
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

/** Everything stored about the donor, as a JSON download. */
donorRoutes.get('/export', async (c) => {
  const data = await account.exportDonorData(c.var.db, c.var.auth.sub);
  c.header('Cache-Control', 'no-store');
  c.header('Content-Disposition', `attachment; filename="donate-and-reuse-export-${data.exportedAt.slice(0, 10)}.json"`);
  return c.json(data);
});

/** Deletes the account: personal data removed, past donations kept anonymized. */
donorRoutes.delete('/account', validate('json', deleteAccountSchema), async (c) => {
  await account.deleteDonorAccount(c.var.db, c.var.config, c.var.auth.sub, c.req.valid('json').password);
  return c.body(null, 204);
});
