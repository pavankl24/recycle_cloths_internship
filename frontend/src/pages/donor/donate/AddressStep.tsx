import { useState } from 'react';
import { PinIcon, PlusIcon } from '../../../components/icons';
import { Alert, Badge, Drawer, SkeletonCard, Textarea, cx, useToast } from '../../../components/ui';
import { api, ApiError } from '../../../lib/api';
import type { Address, AddressInput } from '../../../types';
import { AddressForm, emptyAddress } from '../AddressForm';

/** Step 2: pick a saved pickup address (or add one inline) and leave a note for the NGO. */
export function AddressStep({
  addresses,
  loading,
  onAddressAdded,
  selectedId,
  onSelect,
  note,
  onNoteChange,
  error,
}: {
  addresses: Address[];
  loading: boolean;
  onAddressAdded: (a: Address) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  note: string;
  onNoteChange: (v: string) => void;
  error?: string;
}) {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function save(input: AddressInput) {
    setSaving(true);
    setServerErrors({});
    setFormError(null);
    try {
      const { address } = await api<{ address: Address }>('/addresses', { method: 'POST', body: { ...input, landmark: input.landmark || null } });
      toast.success('Address saved to your address book.');
      onAddressAdded(address);
      setAdding(false);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setServerErrors(err.fieldErrors);
      else setFormError(err instanceof ApiError ? err.message : 'Could not save the address.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-3 text-lg font-semibold">Where should it be picked up from?</legend>
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {addresses.map((a) => {
              const checked = a.id === selectedId;
              return (
                <label
                  key={a.id}
                  className={cx(
                    'relative flex cursor-pointer gap-3 rounded-2xl bg-cream-50 p-4 shadow-soft ring-1 transition-[box-shadow] duration-150 sm:p-5',
                    'has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest-600',
                    checked ? 'ring-2 ring-forest-600' : 'ring-cream-300/70 hover:ring-forest-200',
                  )}
                >
                  <input type="radio" name="pickup" className="mt-1.5 size-5 accent-forest-700" checked={checked} onChange={() => onSelect(a.id)} />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge tone={a.label === 'Home' ? 'accent' : a.label === 'Work' ? 'info' : 'neutral'}>{a.label}</Badge>
                      {a.isDefault && <Badge tone="success">Default</Badge>}
                    </span>
                    <span className="mt-2 block text-lg font-medium">{a.line1}</span>
                    {a.landmark && <span className="block text-base text-ink-500">{a.landmark}</span>}
                    <span className="block text-base text-ink-700">
                      {a.city} – {a.pincode}
                    </span>
                  </span>
                </label>
              );
            })}
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-cream-300 p-4 text-base font-semibold text-forest-800 transition-colors hover:border-forest-200 hover:bg-forest-50"
            >
              <PlusIcon />
              {addresses.length ? 'Add a new address' : 'Add your pickup address'}
            </button>
          </div>
        )}
        {error && (
          <p className="mt-3 text-base font-medium text-danger-600" role="alert">
            {error}
          </p>
        )}
        {!loading && addresses.length === 0 && (
          <Alert tone="info" className="mt-4">
            <span className="inline-flex items-center gap-2">
              <PinIcon size={18} /> You don’t have a saved address yet. Add one to continue.
            </span>
          </Alert>
        )}
      </fieldset>

      <Textarea
        label="Note for the organization (optional)"
        hint="Best days or times for pickup, floor number, anything that helps."
        placeholder="e.g. Weekday evenings after 6 pm. Third floor, no lift."
        value={note}
        onChange={(e) => onNoteChange(e.target.value)}
        maxLength={500}
        showCount
        rows={3}
      />

      <Drawer open={adding} onClose={() => setAdding(false)} title="Add a pickup address" subtitle="It’s also saved to your address book.">
        {adding && (
          <AddressForm
            initial={{ ...emptyAddress(), isDefault: addresses.length === 0 }}
            onSubmit={(a) => void save(a)}
            onCancel={() => setAdding(false)}
            submitting={saving}
            serverErrors={serverErrors}
            formError={formError}
            showDefaultToggle={addresses.length > 0}
          />
        )}
      </Drawer>
    </div>
  );
}
