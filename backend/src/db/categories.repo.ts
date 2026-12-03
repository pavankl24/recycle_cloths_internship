import type { Db } from './client';

export interface CategoryNode {
  id: number;
  name: string;
  children: { id: number; name: string }[];
}

/** Active categories as a two-level tree (top-level groups → subcategories). */
export async function tree(db: Db): Promise<CategoryNode[]> {
  const rows = await db.query<{ id: number; name: string; parent_id: number | null }>(
    'SELECT id, name, parent_id FROM categories WHERE active ORDER BY sort_order, name',
  );
  const roots = new Map<number, CategoryNode>();
  for (const r of rows) if (r.parent_id === null) roots.set(r.id, { id: r.id, name: r.name, children: [] });
  for (const r of rows) if (r.parent_id !== null) roots.get(r.parent_id)?.children.push({ id: r.id, name: r.name });
  return [...roots.values()];
}
