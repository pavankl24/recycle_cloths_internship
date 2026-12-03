import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { requireAuth } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { changePasswordSchema, updateMeSchema, verifyOtpSchema } from '../schemas/users';
import * as authService from '../services/auth.service';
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
  const user = await usersService.updateMe(c.var.db, c.var.auth.sub, c.req.valid('json'));
  return c.json({ user });
});

/**
 * Change password: verifies the current one, then signs out every device
 * (token_version bump + all refresh tokens revoked) and returns a new session
 * for this one. Shared demo accounts are refused (403 DEMO_ACCOUNT).
 */
usersRoutes.post('/me/password', validate('json', changePasswordSchema), async (c) => {
  return c.json(await authService.changePassword(c.var.db, c.var.config, c.var.auth.sub, c.req.valid('json')));
});

// ── Mobile number verification (OTP) ──────────────────────────────────────

usersRoutes.post('/me/phone/send-otp', async (c) => {
  await usersService.getMe(c.var.db, c.var.auth.sub); // suspended accounts cannot request codes
  return c.json(await phone.sendCode(c.var.db, c.var.config, c.var.auth.sub));
});

usersRoutes.post('/me/phone/verify', validate('json', verifyOtpSchema), async (c) => {
  await phone.verifyCode(c.var.db, c.var.config, c.var.auth.sub, c.req.valid('json').code);
  const user = await usersService.getMe(c.var.db, c.var.auth.sub);
  return c.json({ user });
});
