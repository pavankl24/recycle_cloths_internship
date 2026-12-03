import type { Db } from '../db/client';
import { notifyEvent } from '../notifications/notifier';
import { expireStaleRequests } from './donationStateMachine';

/**
 * Scheduled jobs (hourly Cron Trigger). Every job is idempotent: a donation is
 * "claimed" with UPDATE … WHERE <flag> IS NULL RETURNING inside the same
 * transaction that writes its notifications, so running a job twice (or two
 * overlapping runs) never sends an alert twice.
 */

export interface JobResult {
  reminders: number;
  missedPickups: number;
  expiredRequests: number;
  rateNudges: number;
}

/** Claims due donations one by one and notifies inside the claim's transaction. */
async function claimEach(
  db: Db,
  candidatesSql: string,
  claimSql: string,
  onClaimed: (tx: Db, id: string) => Promise<void>,
): Promise<number> {
  const due = await db.query<{ id: string }>(candidatesSql);
  let done = 0;
  for (const { id } of due) {
    const claimed = await db.transaction(async (tx) => {
      const rows = await tx.query(claimSql, [id]);
      if (!rows.length) return false; // someone else already handled it
      await onClaimed(tx, id);
      return true;
    });
    if (claimed) done++;
  }
  return done;
}

/** (a) 24-hour pickup reminder to both parties. */
export const sendPickupReminders = (db: Db) =>
  claimEach(
    db,
    `SELECT id FROM donations
      WHERE status = 'SCHEDULED' AND reminder_sent_at IS NULL
        AND scheduled_start > now() AND scheduled_start <= now() + interval '24 hours'
      ORDER BY scheduled_start LIMIT 500`,
    `UPDATE donations SET reminder_sent_at = now()
      WHERE id = $1 AND status = 'SCHEDULED' AND reminder_sent_at IS NULL
        AND scheduled_start > now() AND scheduled_start <= now() + interval '24 hours'
      RETURNING id`,
    async (tx, id) => {
      await notifyEvent(tx, 'pickup_reminder', id);
    },
  );

/** (b) The slot ended and the NGO hasn't marked it collected: alert both. */
export const alertMissedPickups = (db: Db) =>
  claimEach(
    db,
    `SELECT id FROM donations
      WHERE status = 'SCHEDULED' AND missed_alert_sent_at IS NULL AND scheduled_end < now()
      ORDER BY scheduled_end LIMIT 500`,
    `UPDATE donations SET missed_alert_sent_at = now()
      WHERE id = $1 AND status = 'SCHEDULED' AND missed_alert_sent_at IS NULL AND scheduled_end < now()
      RETURNING id`,
    async (tx, id) => {
      await notifyEvent(tx, 'pickup_missed', id);
    },
  );

/** (d) Ask the donor to rate, 2 days after distribution, if they haven't. */
export const nudgeRatings = (db: Db) =>
  claimEach(
    db,
    `SELECT d.id FROM donations d
      WHERE d.status = 'DISTRIBUTED' AND d.rate_nudge_sent_at IS NULL
        AND d.distributed_at <= now() - interval '2 days'
        AND NOT EXISTS (SELECT 1 FROM ratings r WHERE r.donation_id = d.id)
      ORDER BY d.distributed_at LIMIT 500`,
    `UPDATE donations d SET rate_nudge_sent_at = now()
      WHERE d.id = $1 AND d.status = 'DISTRIBUTED' AND d.rate_nudge_sent_at IS NULL
        AND d.distributed_at <= now() - interval '2 days'
        AND NOT EXISTS (SELECT 1 FROM ratings r WHERE r.donation_id = d.id)
      RETURNING d.id`,
    async (tx, id) => {
      await notifyEvent(tx, 'rate_us', id);
    },
  );

export async function runScheduledJobs(db: Db): Promise<JobResult> {
  return {
    reminders: await sendPickupReminders(db),
    missedPickups: await alertMissedPickups(db),
    // (c) existing request-expiry job
    expiredRequests: await expireStaleRequests(db, { limit: 500 }),
    rateNudges: await nudgeRatings(db),
  };
}
