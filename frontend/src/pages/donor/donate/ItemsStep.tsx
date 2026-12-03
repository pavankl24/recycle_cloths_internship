import { useMemo } from 'react';
import { BoxIcon, PlusIcon, TrashIcon } from '../../../components/icons';
import { Button, Card, Input, Select, type SelectOption } from '../../../components/ui';
import { conditionLabel, type CategoryNode, type DonationItem, type DonationItemInput, type ItemCondition } from '../../../types';

export const MAX_ROWS = 20;
export const MAX_QTY = 500;

export interface ItemRow {
  key: string;
  categoryId: string;
  quantity: string;
  condition: ItemCondition;
  notes: string;
}

/** Random keys: a module counter would restart on hot reload and collide. */
const newKey = () => crypto.randomUUID();
export const emptyRow = (): ItemRow => ({ key: newKey(), categoryId: '', quantity: '1', condition: 'good', notes: '' });

export const rowsFromItems = (items: DonationItem[]): ItemRow[] =>
  items.length
    ? items.map((i) => ({
        key: newKey(),
        categoryId: String(i.categoryId),
        quantity: String(i.quantity),
        condition: i.condition,
        notes: i.notes ?? '',
      }))
    : [emptyRow()];

export const rowsToInput = (rows: ItemRow[]): DonationItemInput[] =>
  rows.map((r) => ({ categoryId: Number(r.categoryId), quantity: Number(r.quantity), condition: r.condition, notes: r.notes.trim() || null }));

/** Same rules as the server; keys match its field paths ("items.0.quantity"). */
export function validateItems(rows: ItemRow[]): Record<string, string> {
  const errors: Record<string, string> = {};
  const seen = new Map<string, number>();
  rows.forEach((r, i) => {
    if (!r.categoryId) errors[`items.${i}.categoryId`] = 'Choose a category.';
    const q = Number(r.quantity);
    if (!Number.isInteger(q) || q < 1) errors[`items.${i}.quantity`] = 'Enter a whole number, at least 1.';
    else if (q > MAX_QTY) errors[`items.${i}.quantity`] = `At most ${MAX_QTY} per row.`;
    if (r.notes.length > 200) errors[`items.${i}.notes`] = 'Keep notes under 200 characters.';
    if (r.categoryId) {
      const key = `${r.categoryId}:${r.condition}`;
      if (seen.has(key)) errors[`items.${i}.categoryId`] = `Same category and condition as item ${seen.get(key)! + 1}. Combine them.`;
      else seen.set(key, i);
    }
  });
  return errors;
}

const CONDITIONS: SelectOption[] = (Object.keys(conditionLabel) as ItemCondition[]).map((c) => ({ value: c, label: conditionLabel[c] }));

export function ItemsStep({
  rows,
  onChange,
  categories,
  errors,
}: {
  rows: ItemRow[];
  onChange: (rows: ItemRow[]) => void;
  categories: CategoryNode[];
  errors: Record<string, string>;
}) {
  const options = useMemo(
    () =>
      categories.flatMap((c) => [
        { value: String(c.id), label: `${c.name} (mixed)` },
        ...c.children.map((ch) => ({ value: String(ch.id), label: `${c.name} › ${ch.name}` })),
      ]),
    [categories],
  );
  const nameOf = (id: string) => options.find((o) => o.value === id)?.label.replace(' (mixed)', '') ?? '';

  const update = (key: string, patch: Partial<ItemRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: string) => onChange(rows.length > 1 ? rows.filter((r) => r.key !== key) : [emptyRow()]);
  const bump = (r: ItemRow, by: number) => {
    const q = Math.min(MAX_QTY, Math.max(1, (Number(r.quantity) || 0) + by));
    update(r.key, { quantity: String(q) });
  };

  const total = rows.reduce((s, r) => s + (Number(r.quantity) > 0 ? Number(r.quantity) : 0), 0);
  const summary = rows.filter((r) => r.categoryId && Number(r.quantity) > 0);

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_18rem]">
      <div>
        <ol className="space-y-4">
          {rows.map((r, i) => (
            <li key={r.key}>
              <Card padding="sm" className="sm:p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-ink-700">Item {i + 1}</h3>
                  <Button
                    size="sm"
                    variant="quiet"
                    className="text-danger-700 hover:bg-danger-50 hover:text-danger-700"
                    icon={<TrashIcon size={18} />}
                    onClick={() => remove(r.key)}
                    aria-label={`Remove item ${i + 1}`}
                  >
                    Remove
                  </Button>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Select
                    label="What is it?"
                    required
                    placeholder="Choose a category"
                    options={options}
                    value={r.categoryId}
                    onChange={(e) => update(r.key, { categoryId: e.target.value })}
                    error={errors[`items.${i}.categoryId`]}
                    className="sm:col-span-2"
                  />
                  <div>
                    <Input
                      label="How many?"
                      required
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_QTY}
                      value={r.quantity}
                      onChange={(e) => update(r.key, { quantity: e.target.value })}
                      error={errors[`items.${i}.quantity`]}
                      leading={
                        <button type="button" onClick={() => bump(r, -1)} className="pointer-events-auto -ml-1 grid size-9 place-items-center rounded-lg text-xl font-bold text-forest-800 hover:bg-forest-50" aria-label={`One less of item ${i + 1}`}>
                          −
                        </button>
                      }
                      trailing={
                        <button type="button" onClick={() => bump(r, 1)} className="pointer-events-auto -mr-1 grid size-9 place-items-center rounded-lg text-xl font-bold text-forest-800 hover:bg-forest-50" aria-label={`One more of item ${i + 1}`}>
                          +
                        </button>
                      }
                    />
                  </div>
                  <Select
                    label="Condition"
                    options={CONDITIONS}
                    value={r.condition}
                    onChange={(e) => update(r.key, { condition: e.target.value as ItemCondition })}
                  />
                  <Input
                    label="Notes (optional)"
                    placeholder="e.g. sizes, colours, brand"
                    value={r.notes}
                    maxLength={200}
                    onChange={(e) => update(r.key, { notes: e.target.value })}
                    error={errors[`items.${i}.notes`]}
                    className="sm:col-span-2"
                  />
                </div>
              </Card>
            </li>
          ))}
        </ol>
        <Button
          variant="secondary"
          icon={<PlusIcon size={20} />}
          className="mt-4 w-full sm:w-auto"
          onClick={() => onChange([...rows, emptyRow()])}
          disabled={rows.length >= MAX_ROWS}
        >
          Add another item
        </Button>
        {rows.length >= MAX_ROWS && <p className="mt-2 text-base text-ink-500">You can add up to {MAX_ROWS} different items per donation.</p>}
        {errors.items && (
          <p className="mt-2 text-base font-medium text-danger-600" role="alert">
            {errors.items}
          </p>
        )}
      </div>

      {/* Running summary */}
      <aside aria-label="Summary" className="xl:sticky xl:top-24 xl:self-start">
        <Card tone="forest">
          <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-forest-700">
            <BoxIcon size={18} /> Your donation
          </p>
          <p className="mt-2 font-display text-4xl font-semibold tabular-nums" aria-live="polite">
            {total} <span className="text-xl text-ink-700">{total === 1 ? 'item' : 'items'}</span>
          </p>
          {summary.length > 0 ? (
            <ul className="mt-3 space-y-1.5 text-base">
              {summary.map((r) => (
                <li key={r.key} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{nameOf(r.categoryId)}</span>
                  <span className="shrink-0 tabular-nums text-ink-700">
                    {r.quantity} · {conditionLabel[r.condition]}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-base text-ink-700">Choose a category to start your list.</p>
          )}
        </Card>
      </aside>
    </div>
  );
}
