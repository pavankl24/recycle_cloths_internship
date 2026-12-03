import * as notifier from '../notifications/notifier';
import type { Db } from './client';

export interface Notification {
  id: string;
  message: string;
  link: string | null;
  type: string;
  donationId: string | null;
  read: boolean;
  createdAt: string;
}

interface Row {
  id: string;
  message: string;
  link: string | null;
  type: string;
  donation_id: string | null;
  read: boolean;
  created_at: Date;
}

const toNotification = (r: Row): Notification => ({
  id: r.id,
  message: r.message,
  link: r.link,
  type: r.type,
  donationId: r.donation_id,
  read: r.read,
  createdAt: r.created_at.toISOString(),
});

/** Account-level notification; goes through the central notifier (all channels). */
export async function create(db: Db, userId: string, message: string, link: string | null = null): Promise<void> {
  await notifier.notifyUser(db, userId, 'verification', message, link);
}

/** Sends the same notification to every admin (e.g. "new organization to review"). */
export async function notifyAdmins(db: Db, message: string, link: string | null = null): Promise<void> {
  await notifier.notifyAdmins(db, 'verification', message, link);
}

/** Unread badge count (served by a partial index). */
export async function unreadCount(db: Db, userId: string): Promise<number> {
  return (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND NOT read', [userId]))[0]!.n;
}

export async function list(
  db: Db,
  userId: string,
  page: number,
  pageSize: number,
  unreadOnly: boolean,
): Promise<{ items: Notification[]; total: number; unreadCount: number }> {
  const counts = await db.query<{ total: number; unread: number }>(
    `SELECT count(*) FILTER (WHERE $2::boolean IS FALSE OR NOT read)::int AS total,
            count(*) FILTER (WHERE NOT read)::int AS unread
       FROM notifications WHERE user_id = $1`,
    [userId, unreadOnly],
  );
  const rows = await db.query<Row>(
    `SELECT id, message, link, type, donation_id, read, created_at FROM notifications
      WHERE user_id = $1 AND ($2::boolean IS FALSE OR NOT read)
      ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4`,
    [userId, unreadOnly, pageSize, (page - 1) * pageSize],
  );
  return { items: rows.map(toNotification), total: counts[0]!.total, unreadCount: counts[0]!.unread };
}

/** Returns false when the notification does not exist or is not the caller's. */
export async function markRead(db: Db, userId: string, id: string): Promise<boolean> {
  const rows = await db.query('UPDATE notifications SET read = true WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);
  return rows.length > 0;
}

export async function markAllRead(db: Db, userId: string): Promise<number> {
  const rows = await db.query('UPDATE notifications SET read = true WHERE user_id = $1 AND NOT read RETURNING id', [userId]);
  return rows.length;
}
