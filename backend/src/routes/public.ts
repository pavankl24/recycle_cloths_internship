import { Hono } from 'hono';
import * as categories from '../db/categories.repo';
import * as stats from '../db/stats.repo';
import type { AppEnv } from '../types';

/** Unauthenticated, read-only data for the landing page and forms. */
export const publicRoutes = new Hono<AppEnv>();

publicRoutes.get('/categories', async (c) => {
  c.header('Cache-Control', 'public, max-age=300');
  return c.json({ categories: await categories.tree(c.var.db) });
});

publicRoutes.get('/stats/public', async (c) => {
  c.header('Cache-Control', 'public, max-age=120');
  return c.json(await stats.publicStats(c.var.db));
});
