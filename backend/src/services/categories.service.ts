import { pgErrorCode, type Db } from '../db/client';
import { audit } from '../lib/audit';
import { errors } from '../lib/errors';

/**
 * Category management (admin).
 * - Two levels: top-level groups and their subcategories.
 * - Deactivating hides a category from new donations and NGO onboarding
 *   (the public tree and both validations only use active ones); existing
 *   donations and NGO profiles keep it.
 * - A category is deleted only if nothing uses it; otherwise deactivate it.
 */

export interface AdminCategory {
  id: number;
  name: string;
  description: string | null;
  parentId: number | null;
  active: boolean;
  sortOrder: number;
  usage: { donationItems: number; donations: number; organizations: number };
  children: AdminCategory[];
}

export async function tree(db: Db): Promise<AdminCategory[]> {
  const rows = await db.query<{
    id: number;
    name: string;
    description: string | null;
    parent_id: number | null;
    active: boolean;
    sort_order: number;
    item_rows: number;
    donations: number;
    orgs: number;
  }>(
    `SELECT c.id, c.name, c.description, c.parent_id, c.active, c.sort_order,
            (SELECT count(*)::int FROM donation_items di WHERE di.category_id = c.id) AS item_rows,
            (SELECT count(DISTINCT di.donation_id)::int FROM donation_items di WHERE di.category_id = c.id) AS donations,
            (SELECT count(*)::int FROM org_categories oc WHERE oc.category_id = c.id) AS orgs
       FROM categories c
      ORDER BY c.sort_order, c.name`,
  );
  const map = new Map<number, AdminCategory>();
  for (const r of rows) {
    map.set(r.id, {
      id: r.id,
      name: r.name,
      description: r.description,
      parentId: r.parent_id,
      active: r.active,
      sortOrder: r.sort_order,
      usage: { donationItems: r.item_rows, donations: r.donations, organizations: r.orgs },
      children: [],
    });
  }
  const roots: AdminCategory[] = [];
  for (const c of map.values()) (c.parentId === null ? roots : map.get(c.parentId)?.children)?.push(c);
  return roots;
}

const duplicate = (err: unknown) => {
  if (pgErrorCode(err) === '23505') throw errors.field('name', 'A category with this name already exists here.');
  throw err;
};

export async function create(db: Db, adminId: string, input: { name: string; parentId?: number | null; description: string | null }) {
  return db.transaction(async (tx) => {
    if (input.parentId) {
      const parent = (await tx.query<{ parent_id: number | null }>('SELECT parent_id FROM categories WHERE id = $1', [input.parentId]))[0];
      if (!parent) throw errors.field('parentId', 'Parent category not found.');
      if (parent.parent_id !== null) throw errors.field('parentId', 'Categories have two levels: choose a top-level group as the parent.');
    }
    const row = (
      await tx
        .query<{ id: number }>(
          `INSERT INTO categories (name, parent_id, description, sort_order)
           VALUES ($1, $2, $3, COALESCE((SELECT max(sort_order) + 1 FROM categories WHERE parent_id IS NOT DISTINCT FROM $2), 1))
           RETURNING id`,
          [input.name, input.parentId ?? null, input.description],
        )
        .catch(duplicate)
    )[0]!;
    await audit(tx, adminId, 'category.create', 'category', row.id, { name: input.name, parentId: input.parentId ?? null });
    return row.id;
  });
}

export async function update(db: Db, adminId: string, id: number, input: { name: string; description: string | null }) {
  await db.transaction(async (tx) => {
    const before = (await tx.query<{ name: string }>('SELECT name FROM categories WHERE id = $1 FOR UPDATE', [id]))[0];
    if (!before) throw errors.notFound('Category not found.');
    await tx.query('UPDATE categories SET name = $2, description = $3 WHERE id = $1', [id, input.name, input.description]).catch(duplicate);
    await audit(tx, adminId, 'category.update', 'category', id, { from: before.name, to: input.name });
  });
}

export async function setActive(db: Db, adminId: string, id: number, active: boolean) {
  await db.transaction(async (tx) => {
    const c = (await tx.query<{ parent_id: number | null; parent_active: boolean | null }>(
      'SELECT c.parent_id, p.active AS parent_active FROM categories c LEFT JOIN categories p ON p.id = c.parent_id WHERE c.id = $1 FOR UPDATE OF c',
      [id],
    ))[0];
    if (!c) throw errors.notFound('Category not found.');
    if (active && c.parent_id !== null && c.parent_active === false) {
      throw errors.conflict('Activate the parent group first.', 'PARENT_INACTIVE');
    }
    await tx.query('UPDATE categories SET active = $2 WHERE id = $1', [id, active]);
    // A deactivated group hides its subcategories too.
    if (!active) await tx.query('UPDATE categories SET active = false WHERE parent_id = $1', [id]);
    await audit(tx, adminId, active ? 'category.activate' : 'category.deactivate', 'category', id);
  });
}

export async function reorder(db: Db, adminId: string, parentId: number | null, orderedIds: number[]) {
  await db.transaction(async (tx) => {
    const siblings = (await tx.query<{ id: number }>('SELECT id FROM categories WHERE parent_id IS NOT DISTINCT FROM $1 FOR UPDATE', [parentId])).map((r) => r.id);
    const same = siblings.length === orderedIds.length && siblings.every((id) => orderedIds.includes(id));
    if (!same) throw errors.field('orderedIds', 'Send every category of this group exactly once.');
    await tx.query(
      'UPDATE categories c SET sort_order = o.pos FROM unnest($1::int[]) WITH ORDINALITY AS o(id, pos) WHERE c.id = o.id',
      [orderedIds],
    );
    await audit(tx, adminId, 'category.reorder', 'category', parentId ?? 'root', { orderedIds });
  });
}

/** Hard delete only when unused (no items, no organizations, no subcategories). */
export async function remove(db: Db, adminId: string, id: number) {
  await db.transaction(async (tx) => {
    const c = (await tx.query<{ name: string; used: boolean }>(
      `SELECT name,
              EXISTS (SELECT 1 FROM donation_items WHERE category_id = $1)
              OR EXISTS (SELECT 1 FROM org_categories WHERE category_id = $1)
              OR EXISTS (SELECT 1 FROM categories WHERE parent_id = $1) AS used
         FROM categories WHERE id = $1 FOR UPDATE`,
      [id],
    ))[0];
    if (!c) throw errors.notFound('Category not found.');
    if (c.used) throw errors.conflict('This category is in use. Deactivate it instead; past donations keep it.', 'CATEGORY_IN_USE');
    await tx.query('DELETE FROM categories WHERE id = $1', [id]);
    await audit(tx, adminId, 'category.delete', 'category', id, { name: c.name });
  });
}
