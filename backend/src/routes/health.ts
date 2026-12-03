import { Hono } from 'hono';
import { logError } from '../lib/log';
import type { AppEnv } from '../types';

export const healthRoutes = new Hono<AppEnv>();

/** Version info baked in at deploy time (wrangler --var), shown on /health. */
const version = (c: { env: { APP_VERSION?: string } }) => c.env.APP_VERSION ?? 'dev';

/**
 * Liveness only: no database query. Use THIS for frequent uptime checks —
 * pinging /health every few minutes would keep Neon's compute awake around
 * the clock and burn the free plan's monthly compute hours (DEPLOYMENT.md).
 */
healthRoutes.get('/live', (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json({ status: 'ok', version: version(c) });
});

/**
 * Readiness: also checks the database (wakes Neon if it scaled to zero).
 * 200 when healthy, 503 when the database is unreachable.
 */
healthRoutes.get('/', async (c) => {
  c.header('Cache-Control', 'no-store');
  const started = Date.now();
  try {
    await c.var.db.query('SELECT 1');
    return c.json({ status: 'ok', version: version(c), database: { status: 'ok', latencyMs: Date.now() - started } });
  } catch (err) {
    logError('health_db_unreachable', err);
    return c.json({ status: 'degraded', version: version(c), database: { status: 'unreachable' } }, 503);
  }
});
