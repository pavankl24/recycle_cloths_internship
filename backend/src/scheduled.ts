import { loadConfig } from './config';
import { createDb } from './db/client';
import { configureFieldCrypto } from './lib/fieldCrypto';
import { logError } from './lib/log';
import { configureNotifier } from './notifications/notifier';
import { runScheduledJobs } from './services/jobs.service';
import type { Bindings } from './types';

/**
 * Hourly Cron Trigger: pickup reminders, missed-pickup alerts, request expiry
 * and rating nudges (services/jobs.service.ts). Every job is idempotent.
 * Request expiry also runs lazily on reads, so local development works
 * without cron.
 */
export async function runScheduled(_event: ScheduledController, env: Bindings, ctx: ExecutionContext): Promise<void> {
  const config = loadConfig(env); // fail loudly on bad configuration
  configureNotifier({ email: config.emailNotifications });
  await configureFieldCrypto(config.dataKey, config.dataKeyPrevious); // same setup as requests
  const connectionString = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  if (!connectionString) {
    console.error('Neither HYPERDRIVE nor DATABASE_URL is configured');
    return;
  }
  const db = createDb(connectionString);
  try {
    const result = await runScheduledJobs(db);
    console.log('Scheduled jobs:', JSON.stringify(result)); // counts only
  } catch (err) {
    logError('scheduled_jobs_failed', err);
    throw err;
  } finally {
    ctx.waitUntil(db.close());
  }
}
