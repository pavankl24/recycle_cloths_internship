import { Hono } from 'hono';
import { z } from 'zod';
import * as repo from '../db/notifications.repo';
import { errors } from '../lib/errors';
import { uuidParamOrNotFound, validate } from '../lib/validate';
import { requireAuth } from '../middleware/auth';
import { limitWrites } from '../middleware/rateLimit';
import { paginationQuery, toPage } from '../schemas/common';
import type { AppEnv } from '../types';

/** In-app notifications for every role. Always scoped to the caller. */
export const notificationRoutes = new Hono<AppEnv>();

notificationRoutes.use('*', requireAuth, limitWrites('notifications'));

const listQuery = z.object({
  ...paginationQuery,
  unread: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

notificationRoutes.get('/', validate('query', listQuery), async (c) => {
  const { page, pageSize, unread } = c.req.valid('query');
  const { items, total, unreadCount } = await repo.list(c.var.db, c.var.auth.sub, page, pageSize, unread);
  return c.json({ ...toPage(items, total, page, pageSize), unreadCount });
});

// Cheap badge poll (the frontend calls it every 30 s while the tab is visible).
notificationRoutes.get('/unread-count', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  return c.json({ unreadCount: await repo.unreadCount(c.var.db, c.var.auth.sub) });
});

// Registered before "/:id/read" so "read-all" is never treated as an id.
notificationRoutes.patch('/read-all', async (c) => {
  const updated = await repo.markAllRead(c.var.db, c.var.auth.sub);
  return c.json({ updated, unreadCount: 0 });
});

notificationRoutes.patch('/:id/read', async (c) => {
  const id = uuidParamOrNotFound(c.req.param('id'), 'Notification not found.');
  if (!(await repo.markRead(c.var.db, c.var.auth.sub, id))) throw errors.notFound('Notification not found.');
  return c.json({ id, read: true });
});
