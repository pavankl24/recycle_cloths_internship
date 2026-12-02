import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { rateLimit } from '../middleware/rateLimit';
import { loginSchema, registerSchema } from '../schemas/auth';
import * as authService from '../services/auth.service';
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
