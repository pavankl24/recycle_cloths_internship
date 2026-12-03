import { createMiddleware } from 'hono/factory';
import { errors } from '../lib/errors';
import type { AppEnv } from '../types';

/**
 * Basic fixed-window rate limiter kept in isolate memory.
 *
 * Caveat: Cloudflare runs many isolates, so in production this is a per-isolate,
 * best-effort limit (it still blunts a single client hammering an endpoint).
 * For a hard global limit, add a Cloudflare WAF rate-limiting rule — see README.
 */
interface Window {
  count: number;
  resetAt: number; // epoch ms
}

const windows = new Map<string, Window>();
const MAX_TRACKED_KEYS = 10_000;

function sweep(now: number) {
  for (const [key, w] of windows) if (w.resetAt <= now) windows.delete(key);
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

interface LimitOptions {
  /** Bucket name, e.g. "login". */
  name: string;
  /** Which config limit to use. */
  kind: 'auth' | 'write' | 'public';
  /** Only count POST/PUT/PATCH/DELETE (reads pass through). */
  writesOnly?: boolean;
}

function limiter({ name, kind, writesOnly }: LimitOptions) {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (writesOnly && READ_METHODS.has(c.req.method)) return next();

    const cfg = c.var.config;
    const { max, windowSeconds } = kind === 'auth' ? cfg.authRateLimit : kind === 'public' ? cfg.publicRateLimit : cfg.writeRateLimit;
    // Logged-in callers are limited per user; anonymous ones per IP.
    // CF-Connecting-IP is set by Cloudflare's edge (and wrangler dev) and cannot be spoofed there.
    const who = c.get('auth')?.sub ?? `ip:${c.req.header('CF-Connecting-IP') ?? 'unknown'}`;
    const key = `${name}:${who}`;
    const now = Date.now();

    if (windows.size > MAX_TRACKED_KEYS) sweep(now);

    let w = windows.get(key);
    if (!w || w.resetAt <= now) {
      w = { count: 0, resetAt: now + windowSeconds * 1000 };
      windows.set(key, w);
    }
    w.count++;

    const retryAfter = Math.max(1, Math.ceil((w.resetAt - now) / 1000));
    c.header('RateLimit-Limit', String(max));
    c.header('RateLimit-Remaining', String(Math.max(0, max - w.count)));
    c.header('RateLimit-Reset', String(retryAfter));

    if (w.count > max) {
      c.header('Retry-After', String(retryAfter));
      throw errors.rateLimited(retryAfter);
    }
    await next();
  });
}

/** Strict limit for login/register (per IP). */
export const rateLimit = (name: string) => limiter({ name, kind: 'auth' });

/**
 * Limit for state-changing requests on a router. Mount after requireAuth /
 * requireRole so the bucket is per user:  router.use('*', requireRole('donor'), limitWrites('addresses'))
 */
export const limitWrites = (name: string) => limiter({ name, kind: 'write', writesOnly: true });

/** Per-IP limit for the unauthenticated public reads (directory, categories, stats). */
export const limitPublic = (name: string) => limiter({ name, kind: 'public' });
