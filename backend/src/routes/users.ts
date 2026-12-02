import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { requireAuth } from '../middleware/auth';
import { updateMeSchema } from '../schemas/users';
import * as usersService from '../services/users.service';
import type { AppEnv } from '../types';

export const usersRoutes = new Hono<AppEnv>();

// Any logged-in role may read/update their own profile.
usersRoutes.use('*', requireAuth);

usersRoutes.get('/me', async (c) => {
  const user = await usersService.getMe(c.var.db, c.var.auth.sub);
  return c.json({ user });
});

usersRoutes.put('/me', validate('json', updateMeSchema), async (c) => {
  const user = await usersService.updateMe(c.var.db, c.var.config, c.var.auth.sub, c.req.valid('json'));
  return c.json({ user });
});
