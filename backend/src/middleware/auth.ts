import { createMiddleware } from 'hono/factory';
import { verify } from 'hono/jwt';
import { errors } from '../lib/errors';
import type { AppEnv, AuthClaims, Role } from '../types';

const ROLES: readonly Role[] = ['donor', 'ngo', 'admin'];

/** Requires a valid "Authorization: Bearer <jwt>" header; sets c.var.auth. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw errors.unauthorized();

  let payload: Record<string, unknown>;
  try {
    // Pin the algorithm so a token can never pick its own (e.g. "none").
    payload = await verify(match[1]!, c.var.config.jwtSecret, 'HS256');
  } catch (err) {
    if (err instanceof Error && err.name === 'JwtTokenExpired') throw errors.tokenExpired();
    throw errors.unauthorized('Your session is invalid. Please log in again.');
  }

  const { sub, role, exp, iat } = payload;
  if (typeof sub !== 'string' || !ROLES.includes(role as Role) || typeof exp !== 'number') {
    throw errors.unauthorized('Your session is invalid. Please log in again.');
  }
  c.set('auth', { sub, role: role as Role, exp, iat: typeof iat === 'number' ? iat : 0 } satisfies AuthClaims);
  await next();
});

/**
 * Role guard. Use after requireAuth, or on its own (it runs requireAuth first
 * when no auth context exists yet):  app.get('/x', requireRole('admin'), handler)
 */
export const requireRole = (...allowed: Role[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const check = async () => {
      if (!allowed.includes(c.var.auth.role)) throw errors.forbidden();
      await next();
    };
    if (c.get('auth')) return check();
    return requireAuth(c, check);
  });
