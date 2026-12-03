import { loadConfig } from './config';
import { createDb } from './db/client';
import { expireStaleRequests } from './services/donationStateMachine';
import type { Bindings } from './types';

/**
 * Cron Trigger handler. Expires donation requests the NGO did not answer in
 * time. The same check also runs lazily whenever donations are read, so local
 * development works without cron.
 */
export async function runScheduled(_event: ScheduledController, env: Bindings, ctx: ExecutionContext): Promise<void> {
  loadConfig(env); // fail loudly on bad configuration
  const connectionString = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  if (!connectionString) {
    console.error('Neither HYPERDRIVE nor DATABASE_URL is configured');
    return;
  }
  const db = createDb(connectionString);
  try {
    const expired = await expireStaleRequests(db, { limit: 500 });
    if (expired) console.log(`Expired ${expired} donation request(s).`);
  } finally {
    ctx.waitUntil(db.close());
  }
}
