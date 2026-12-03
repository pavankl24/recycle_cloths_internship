import type { Db } from '../db/client';
import { TEMPLATES, type AccountEventType, type DonationContext, type EventData, type EventType, type Recipient } from './templates';

/**
 * Central notification module.
 *
 * Business code calls notifyEvent(type, donation, …) (or notifyUser for
 * account-level messages). The Notifier renders the template and hands one
 * message per recipient to every enabled channel. Adding a real email or SMS
 * channel later means adding a channel here, not touching business code.
 */

export interface OutgoingNotification {
  userId: string;
  type: EventType | AccountEventType;
  message: string;
  link: string | null;
  donationId: string | null;
}

export interface NotificationChannel {
  readonly name: string;
  send(db: Db, n: OutgoingNotification): Promise<void>;
}

/** In-app: a row in `notifications`, written in the caller's transaction. */
export const inAppChannel: NotificationChannel = {
  name: 'in_app',
  async send(db, n) {
    await db.query('INSERT INTO notifications (user_id, type, message, link, donation_id) VALUES ($1, $2, $3, $4, $5)', [
      n.userId,
      n.type,
      n.message,
      n.link,
      n.donationId,
    ]);
  },
};

/**
 * Email channel STUB. Behind the EMAIL_NOTIFICATIONS flag; it only logs what
 * it would send. A real provider (e.g. an HTTP email API called from the
 * Worker) replaces the body of send() later.
 */
export const emailChannelStub: NotificationChannel = {
  name: 'email',
  async send(_db, n) {
    // Ids and type only: the message text can contain names.
    console.log(JSON.stringify({ level: 'info', event: 'email_stub', userId: n.userId, type: n.type }));
  },
};

let channels: NotificationChannel[] = [inAppChannel];

/** Called once per request / cron run from the validated config. */
export function configureNotifier(opts: { email: boolean }): void {
  channels = opts.email ? [inAppChannel, emailChannelStub] : [inAppChannel];
}

export const activeChannels = () => channels.map((c) => c.name);

async function dispatch(db: Db, n: OutgoingNotification): Promise<void> {
  for (const ch of channels) await ch.send(db, n);
}

const linkFor = (role: Recipient, donationId: string) =>
  role === 'donor' ? `/donor/donations/${donationId}` : `/ngo/requests/${donationId}`;

/** Loads what the templates need about a donation (sees uncommitted changes in the same transaction). */
export async function loadDonationContext(db: Db, donationId: string): Promise<DonationContext | null> {
  const r = (
    await db.query<{
      id: string;
      donor_id: string;
      donor_name: string;
      org_user_id: string | null;
      org_name: string | null;
      item_count: number;
      city: string | null;
      scheduled_start: Date | null;
      scheduled_end: Date | null;
      expires_at: Date | null;
      beneficiaries_helped: number | null;
    }>(
      `SELECT d.id, d.donor_id, u.name AS donor_name, o.user_id AS org_user_id, o.name AS org_name,
              COALESCE((SELECT sum(quantity) FROM donation_items WHERE donation_id = d.id), 0)::int AS item_count,
              a.city, d.scheduled_start, d.scheduled_end, d.expires_at, d.beneficiaries_helped
         FROM donations d
         JOIN users u ON u.id = d.donor_id
         LEFT JOIN organizations o ON o.id = d.org_id
         LEFT JOIN addresses a ON a.id = d.pickup_address_id
        WHERE d.id = $1`,
      [donationId],
    )
  )[0];
  if (!r) return null;
  return {
    id: r.id,
    donorUserId: r.donor_id,
    donorFirstName: r.donor_name.trim().split(/\s+/)[0] ?? r.donor_name,
    orgUserId: r.org_user_id,
    orgName: r.org_name,
    itemCount: r.item_count,
    city: r.city,
    scheduledStart: r.scheduled_start,
    scheduledEnd: r.scheduled_end,
    expiresAt: r.expires_at,
    beneficiariesHelped: r.beneficiaries_helped,
  };
}

/**
 * Notifies the parties of a donation about an event.
 * `to` limits the recipients (default: every role the type has a template for).
 * `orgUserId` overrides the organization recipient (e.g. an NGO whose request
 * just closed, when donations.org_id already points elsewhere).
 */
export async function notifyEvent(
  db: Db,
  type: EventType,
  donation: string | DonationContext,
  opts: { to?: Recipient[]; data?: EventData; orgUserId?: string | null } = {},
): Promise<number> {
  const ctx = typeof donation === 'string' ? await loadDonationContext(db, donation) : donation;
  if (!ctx) return 0;
  const templates = TEMPLATES[type];
  const roles = (opts.to ?? (Object.keys(templates) as Recipient[])).filter((r) => templates[r]);
  let sent = 0;
  for (const role of roles) {
    const userId = role === 'donor' ? ctx.donorUserId : (opts.orgUserId ?? ctx.orgUserId);
    if (!userId) continue;
    await dispatch(db, {
      userId,
      type,
      message: templates[role]!(ctx, opts.data ?? {}).slice(0, 500),
      link: linkFor(role, ctx.id),
      donationId: ctx.id,
    });
    sent++;
  }
  return sent;
}

/** Account-level notification (verification, suspension…). */
export async function notifyUser(db: Db, userId: string, type: AccountEventType, message: string, link: string | null = null): Promise<void> {
  await dispatch(db, { userId, type, message: message.slice(0, 500), link, donationId: null });
}

/** Same message to every active admin. */
export async function notifyAdmins(db: Db, type: AccountEventType, message: string, link: string | null = null): Promise<void> {
  const admins = await db.query<{ id: string }>(`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`);
  for (const a of admins) await notifyUser(db, a.id, type, message, link);
}
