import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { limitPublic, rateLimit } from '../middleware/rateLimit';
import { loginSchema, refreshSchema, registerSchema } from '../schemas/auth';
import * as authService from '../services/auth.service';
import { revokeFamily, rotateSession } from '../services/token.service';
import type { AppEnv } from '../types';

export const authRoutes = new Hono<AppEnv>();

// Rate limit runs before validation so even malformed spam counts.
authRoutes.post('/register', rateLimit('register'), validate('json', registerSchema), async (c) => {
  const result = await authService.register(c.var.db, c.var.config, c.req.valid('json'));
  return c.json(result, 201);
});

authRoutes.post('/login', rateLimit('login'), validate('json', loginSchema), async (c) => {
  const result = await authService.login(c.var.db, c.var.config, c.req.valid('json'));
  return c.json(result);
});

/**
 * Exchanges a refresh token for a new access token + rotated refresh token.
 * Every page load and every 15 minutes of use calls this, and many people can
 * share one IP (offices, colleges, mobile carriers), so it uses the roomier
 * public limit: refresh tokens are 256-bit random values, not guessable.
 */
authRoutes.post('/refresh', limitPublic('refresh'), validate('json', refreshSchema), async (c) => {
  const session = await rotateSession(c.var.db, c.var.config, c.req.valid('json').refreshToken);
  const { userId: _userId, ...body } = session;
  return c.json(body);
});

/** Ends the session family of this refresh token. Always 204 (no token oracle). */
authRoutes.post('/logout', limitPublic('logout'), validate('json', refreshSchema), async (c) => {
  await revokeFamily(c.var.db, c.req.valid('json').refreshToken);
  return c.body(null, 204);
});
