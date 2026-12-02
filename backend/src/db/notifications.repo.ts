import type { Db } from './client';

export interface Notification {
  id: string;
  message: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

interface Row {
  id: string;
  message: string;
  link: string | null;
  read: boolean;
  created_at: Date;
}

const toNotification = (r: Row): Notification => ({
  id: r.id,
  message: r.message,
  link: r.link,
  read: r.read,
  createdAt: r.created_at.toISOString(),
});

export async function create(db: Db, userId: string, message: string, link: string | null = null): Promise<void> {
  await db.query('INSERT INTO notifications (user_id, message, link) VALUES ($1, $2, $3)', [userId, message, link]);
}

/** Sends the same notification to every admin (e.g. "new organization to review"). */
export async function notifyAdmins(db: Db, message: string, link: string | null = null): Promise<void> {
  await db.query(
    `INSERT INTO notifications (user_id, message, link)
     SELECT id, $1, $2 FROM users WHERE role = 'admin' AND status = 'active'`,
    [message, link],
  );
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
    `SELECT id, message, link, read, created_at FROM notifications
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
