import { createMiddleware } from 'hono/factory';
import { verify } from 'hono/jwt';
import { AppError, errors } from '../lib/errors';
import type { AppEnv, AuthClaims, Role } from '../types';

const ROLES: readonly Role[] = ['donor', 'ngo', 'admin'];

/**
 * Requires a valid "Authorization: Bearer <access token>" header; sets c.var.auth.
 *
 * Besides the signature and expiry, every request re-checks the account with
 * one indexed primary-key lookup, so that
 *   - a password change / logout-everywhere (token_version bump),
 *   - a deleted account, or a role change
 * take effect immediately instead of when the token expires, and
 *   - a suspended account is refused everywhere (403 ACCOUNT_SUSPENDED).
 */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) throw errors.unauthorized();

  let payload: Record<string, unknown>;
  try {
    // Pin the algorithm so a token can never pick its own (e.g. "none").
    payload = await verify(match[1]!, c.var.config.jwtSecret, 'HS256');
  } catch (err) {
    if (err instanceof Error && err.name === 'JwtTokenExpired') throw errors.tokenExpired();
    throw errors.unauthorized('Your session is invalid. Please log in again.');
  }

  const { sub, role, exp, iat, tv } = payload;
  if (typeof sub !== 'string' || !ROLES.includes(role as Role) || typeof exp !== 'number' || typeof tv !== 'number') {
    throw errors.unauthorized('Your session is invalid. Please log in again.');
  }

  const account = (
    await c.var.db.query<{ role: Role; status: string; token_version: number }>(
      'SELECT role, status, token_version FROM users WHERE id = $1',
      [sub],
    )
  )[0];
  if (!account || account.status === 'deleted' || account.token_version !== tv || account.role !== role) {
    throw new AppError(401, 'SESSION_REVOKED', 'Your session has ended. Please log in again.');
  }
  if (account.status !== 'active') {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact support.');
  }

  c.set('auth', { sub, role: role as Role, tv, exp, iat: typeof iat === 'number' ? iat : 0 } satisfies AuthClaims);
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
