import { Hono } from 'hono';
import type { AppEnv } from '../types';

export const healthRoutes = new Hono<AppEnv>();

/** Liveness + database check. 200 when healthy, 503 when the DB is unreachable. */
healthRoutes.get('/', async (c) => {
  const started = Date.now();
  try {
    await c.var.db.query('SELECT 1');
    return c.json({ status: 'ok', database: { status: 'ok', latencyMs: Date.now() - started } });
  } catch (err) {
    console.error('Health check: database unreachable', err);
    return c.json({ status: 'degraded', database: { status: 'unreachable' } }, 503);
  }
});
