import { useState, type FormEvent } from 'react';
import { EditIcon, PlusIcon, TrashIcon } from '../../components/icons';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Badge, Button, Card, ConfirmDialog, Input, Modal, SkeletonCard, cx, useToast } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { useDocumentTitle } from '../../hooks/useMisc';
import { api, ApiError } from '../../lib/api';
import type { AdminCategory } from '../../types';

type Res = { categories: AdminCategory[] };

/**
 * Category tree editor. Deactivating hides a category from new donations and
 * NGO onboarding; past donations keep it. Categories in use can't be deleted.
 */
export function Categories() {
  useDocumentTitle('Categories');
  const toast = useToast();
  const { data, loading, error, setData } = useFetch<Res>('/admin/categories');
  const [editing, setEditing] = useState<{ mode: 'add'; parentId: number | null } | { mode: 'rename'; cat: AdminCategory } | null>(null);
  const [deleting, setDeleting] = useState<AdminCategory | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  async function run(id: number | null, call: () => Promise<Res>, ok: string) {
    setBusy(id);
    try {
      setData(await call());
      toast.success(ok);
    } catch (err) {
      toast.error(err instanceof ApiError ? (Object.values(err.fieldErrors)[0] ?? err.message) : 'Something went wrong.');
      throw err;
    } finally {
      setBusy(null);
    }
  }

  const toggle = (c: AdminCategory) =>
    run(c.id, () => api<Res>(`/admin/categories/${c.id}/active`, { method: 'PATCH', body: { active: !c.active } }), c.active ? `“${c.name}” hidden from new donations.` : `“${c.name}” is active again.`).catch(() => undefined);

  const move = (siblings: AdminCategory[], index: number, dir: -1 | 1, parentId: number | null) => {
    const ids = siblings.map((s) => s.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    void run(siblings[index]!.id, () => api<Res>('/admin/categories/reorder', { method: 'PATCH', body: { parentId, orderedIds: ids } }), 'Order saved.').catch(() => undefined);
  };

  const row = (c: AdminCategory, siblings: AdminCategory[], i: number, parentId: number | null, child: boolean) => {
    const used = c.usage.donationItems + c.usage.organizations + c.children.length > 0;
    return (
      <div className={cx('flex flex-wrap items-center gap-3 px-4 py-3', child && 'pl-8 sm:pl-12', !c.active && 'bg-cream-100/80')}>
        <div className="flex flex-col">
          <button type="button" className="grid size-7 place-items-center rounded text-ink-500 hover:bg-cream-200 disabled:opacity-30" onClick={() => move(siblings, i, -1, parentId)} disabled={i === 0 || busy !== null} aria-label={`Move ${c.name} up`}>
            ▲
          </button>
          <button type="button" className="grid size-7 place-items-center rounded text-ink-500 hover:bg-cream-200 disabled:opacity-30" onClick={() => move(siblings, i, 1, parentId)} disabled={i === siblings.length - 1 || busy !== null} aria-label={`Move ${c.name} down`}>
            ▼
          </button>
        </div>
        <div className="min-w-0 flex-1">
          <p className={cx('font-semibold', child ? 'text-base' : 'text-lg', !c.active && 'text-ink-500 line-through decoration-1')}>
            {c.name} {!c.active && <Badge className="ml-1 no-underline">Inactive</Badge>}
          </p>
          <p className="text-sm text-ink-500">
            {c.usage.donations} donation{c.usage.donations === 1 ? '' : 's'} · {c.usage.organizations} NGO{c.usage.organizations === 1 ? '' : 's'}
            {c.description && ` · ${c.description}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 text-sm font-semibold">
            <input type="checkbox" role="switch" aria-checked={c.active} className="size-5 accent-forest-700" checked={c.active} onChange={() => void toggle(c)} disabled={busy !== null} />
            Active
          </label>
          <Button size="sm" variant="ghost" icon={<EditIcon size={18} />} onClick={() => setEditing({ mode: 'rename', cat: c })} aria-label={`Rename ${c.name}`}>
            Rename
          </Button>
          {!used && (
            <Button size="sm" variant="quiet" className="text-danger-700" icon={<TrashIcon size={18} />} onClick={() => setDeleting(c)} aria-label={`Delete ${c.name}`}>
              Delete
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <PageHeader
        title="Categories"
        description="What donors can give and NGOs can accept. Inactive categories are hidden from new donations but stay on past ones."
        actions={
          <Button icon={<PlusIcon size={20} />} onClick={() => setEditing({ mode: 'add', parentId: null })}>
            Add group
          </Button>
        }
      />
      {error ? (
        <Alert>{error.message}</Alert>
      ) : loading && !data ? (
        <SkeletonCard lines={6} />
      ) : (
        <div className="space-y-5">
          {data!.categories.map((g, gi, groups) => (
            <Card key={g.id} padding="none" className="overflow-hidden">
              <div className="border-b border-cream-300/70 bg-cream-100/60">{row(g, groups, gi, null, false)}</div>
              <ul className="divide-y divide-cream-300/60">
                {g.children.map((ch, ci) => (
                  <li key={ch.id}>{row(ch, g.children, ci, g.id, true)}</li>
                ))}
              </ul>
              <div className="border-t border-cream-300/70 px-4 py-2 sm:pl-12">
                <Button size="sm" variant="ghost" icon={<PlusIcon size={18} />} onClick={() => setEditing({ mode: 'add', parentId: g.id })}>
                  Add to {g.name}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.mode === 'rename' ? 'Rename category' : editing?.parentId ? 'Add a subcategory' : 'Add a group'}>
        {editing && (
          <NameForm
            initial={editing.mode === 'rename' ? editing.cat : null}
            onCancel={() => setEditing(null)}
            onSave={async (name, description) => {
              await run(
                null,
                () =>
                  editing.mode === 'rename'
                    ? api<Res>(`/admin/categories/${editing.cat.id}`, { method: 'PUT', body: { name, description } })
                    : api<Res>('/admin/categories', { method: 'POST', body: { name, description, parentId: editing.parentId } }),
                editing.mode === 'rename' ? 'Renamed.' : `“${name}” added.`,
              );
              setEditing(null);
            }}
          />
        )}
      </Modal>
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => run(deleting!.id, () => api<Res>(`/admin/categories/${deleting!.id}`, { method: 'DELETE' }), 'Deleted.')}
        tone="danger"
        title={`Delete “${deleting?.name}”?`}
        message="It isn’t used by any donation or organization, so it can be removed completely."
        confirmLabel="Delete"
      />
    </>
  );
}

function NameForm({ initial, onSave, onCancel }: { initial: AdminCategory | null; onSave: (name: string, description: string | null) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Name is required.');
    setBusy(true);
    try {
      await onSave(name.trim(), description.trim() || null);
    } catch {
      // toast already shown
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Input label="Name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus />
      <Input label="Description (optional)" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="quiet" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          Save
        </Button>
      </div>
    </form>
  );
}
