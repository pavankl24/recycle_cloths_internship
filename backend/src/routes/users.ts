import { Hono } from 'hono';
import { z } from 'zod';
import { validate } from '../lib/validate';
import { requireAuth } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { updateMeSchema } from '../schemas/users';
import * as phone from '../services/phone.service';
import * as usersService from '../services/users.service';
import type { AppEnv } from '../types';

export const usersRoutes = new Hono<AppEnv>();

// Any logged-in role may read/update their own profile.
usersRoutes.use('*', requireAuth, limitWrites('users'));

usersRoutes.get('/me', async (c) => {
  const user = await usersService.getMe(c.var.db, c.var.auth.sub);
  return c.json({ user });
});

usersRoutes.put('/me', validate('json', updateMeSchema), async (c) => {
  const user = await usersService.updateMe(c.var.db, c.var.config, c.var.auth.sub, c.req.valid('json'));
  return c.json({ user });
});

// ── Mobile number verification (OTP) ──────────────────────────────────────

usersRoutes.post('/me/phone/send-otp', async (c) => {
  await usersService.getMe(c.var.db, c.var.auth.sub); // suspended accounts cannot request codes
  return c.json(await phone.sendCode(c.var.db, c.var.config, c.var.auth.sub));
});

const verifyOtpSchema = z.object({
  code: z
    .string({ error: 'Enter the 6-digit code.' })
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code we sent you.'),
});

usersRoutes.post('/me/phone/verify', validate('json', verifyOtpSchema), async (c) => {
  await phone.verifyCode(c.var.db, c.var.config, c.var.auth.sub, c.req.valid('json').code);
  const user = await usersService.getMe(c.var.db, c.var.auth.sub);
  return c.json({ user });
});
