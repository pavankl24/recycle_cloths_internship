import { createMiddleware } from 'hono/factory';
import { errors } from '../lib/errors';
import type { AppEnv } from '../types';

/**
 * Basic fixed-window rate limiter kept in isolate memory.
 *
 * Caveat: Cloudflare runs many isolates, so in production this is a per-isolate,
 * best-effort limit (it still blunts a single client hammering /auth/login).
 * For a hard global limit, add a Cloudflare Rate Limiting rule or the Workers
 * Rate Limiting binding — see README "Deployment plan".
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

export const rateLimit = (name: string) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const { max, windowSeconds } = c.var.config.authRateLimit;
    // CF-Connecting-IP is set by Cloudflare's edge (and by wrangler dev) and cannot be spoofed there.
    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
    const key = `${name}:${ip}`;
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
