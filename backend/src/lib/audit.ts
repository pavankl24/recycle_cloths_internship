import type { Db } from '../db/client';

/**
 * Admin audit log. Every admin write calls this inside the same transaction
 * as the change, so the log can never disagree with the data.
 */
export async function audit(
  db: Db,
  adminId: string,
  action: string,
  entityType: 'organization' | 'complaint' | 'category' | 'donation',
  entityId: string | number,
  detail: Record<string, unknown> = {},
): Promise<void> {
  await db.query('INSERT INTO admin_actions (admin_id, action, entity_type, entity_id, detail) VALUES ($1, $2, $3, $4, $5)', [
    adminId,
    action,
    entityType,
    String(entityId),
    JSON.stringify(detail),
  ]);
}
