import { createMiddleware } from 'hono/factory';
import { loadConfig } from '../config';
import { createDb } from '../db/client';
import { AppError } from '../lib/errors';
import { configureFieldCrypto } from '../lib/fieldCrypto';
import { configureNotifier } from '../notifications/notifier';
import type { AppEnv } from '../types';

/** Loads validated config into c.var.config and sets up the per-isolate helpers. */
export const withConfig = createMiddleware<AppEnv>(async (c, next) => {
  const config = loadConfig(c.env);
  c.set('config', config);
  configureNotifier({ email: config.emailNotifications });
  await configureFieldCrypto(config.dataKey, config.dataKeyPrevious);
  await next();
});

/**
 * HTTPS only outside local development. Cloudflare terminates TLS, so the
 * Worker sees the original scheme in the URL; plain-HTTP API calls are
 * refused (not redirected: a redirect would already have leaked the token).
 */
export const requireHttps = createMiddleware<AppEnv>(async (c, next) => {
  if (c.var.config.environment !== 'development' && new URL(c.req.url).protocol !== 'https:') {
    throw new AppError(403, 'HTTPS_REQUIRED', 'Use https:// to call this API.');
  }
  await next();
});

/**
 * Provides c.var.db. Production uses the Hyperdrive binding; local dev falls
 * back to DATABASE_URL — the same code runs in both, no switch needed.
 */
export const withDb = createMiddleware<AppEnv>(async (c, next) => {
  const connectionString = c.env.HYPERDRIVE?.connectionString ?? c.env.DATABASE_URL;
  if (!connectionString) {
    console.error('Neither HYPERDRIVE nor DATABASE_URL is configured');
    throw new AppError(500, 'CONFIG_ERROR', 'The server is not configured correctly.');
  }
  const db = createDb(connectionString);
  c.set('db', db);
  try {
    await next();
  } finally {
    // Close after the response is sent so the client is not kept waiting.
    c.executionCtx.waitUntil(db.close());
  }
});
