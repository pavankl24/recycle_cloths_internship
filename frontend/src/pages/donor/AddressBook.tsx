import { useState } from 'react';
import { EditIcon, PinIcon, PlusIcon, StarIcon, TrashIcon } from '../../components/icons';
import { EmptyAddressesArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Badge, Button, Card, ConfirmDialog, Drawer, EmptyState, SkeletonCard, useToast } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { useDocumentTitle } from '../../hooks/useMisc';
import { api, ApiError } from '../../lib/api';
import type { Address, AddressInput } from '../../types';
import { AddressForm, emptyAddress, toInput } from './AddressForm';

const MAX = 10;

export function AddressBook() {
  useDocumentTitle('My addresses');
  const toast = useToast();
  const { data, loading, error, reload, setData } = useFetch<{ addresses: Address[] }>('/addresses');
  const addresses = data?.addresses ?? [];

  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const closeForm = () => {
    setEditing(null);
    setServerErrors({});
    setFormError(null);
  };

  async function save(input: AddressInput) {
    setSaving(true);
    setServerErrors({});
    setFormError(null);
    const body = { ...input, landmark: input.landmark || null };
    try {
      if (editing === 'new') {
        await api('/addresses', { method: 'POST', body });
        toast.success('Address added.');
      } else if (editing) {
        await api(`/addresses/${editing.id}`, { method: 'PUT', body });
        toast.success('Address updated.');
      }
      closeForm();
      await reload();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setServerErrors(err.fieldErrors);
      else setFormError(err instanceof ApiError ? err.message : 'Could not save the address.');
    } finally {
      setSaving(false);
    }
  }

  /** Optimistic: move the Default badge immediately; roll back if the server says no. */
  async function makeDefault(a: Address) {
    const before = data;
    setData((d) => (d ? { addresses: d.addresses.map((x) => ({ ...x, isDefault: x.id === a.id })) } : d));
    try {
      await api(`/addresses/${a.id}/default`, { method: 'PATCH' });
      toast.success(`${a.label} is now your default pickup address.`);
      await reload();
    } catch (err) {
      setData(before);
      toast.error(err instanceof ApiError ? err.message : 'Could not change the default address.');
    }
  }

  async function remove(a: Address) {
    try {
      await api(`/addresses/${a.id}`, { method: 'DELETE' });
      toast.success('Address deleted.');
      await reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the address.');
      throw err; // keep the confirm dialog open
    }
  }

  const canAdd = addresses.length < MAX;

  return (
    <>
      <PageHeader
        title="My addresses"
        description="Where should organizations pick up your donations? Your default address is suggested first."
        actions={
          addresses.length > 0 && (
            <Button icon={<PlusIcon size={20} />} onClick={() => setEditing('new')} disabled={!canAdd}>
              Add address
            </Button>
          )
        }
      />

      {error ? (
        <Alert title="We couldn’t load your addresses.">
          {error.message}{' '}
          <button type="button" className="font-semibold underline" onClick={() => void reload()}>
            Try again
          </button>
        </Alert>
      ) : loading && !data ? (
        <div className="grid gap-4 md:grid-cols-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : addresses.length === 0 ? (
        <EmptyState
          illustration={<EmptyAddressesArt />}
          title="No addresses yet"
          description="Add the address where you’d like donations to be collected. You can save up to 10."
          action={
            <Button icon={<PlusIcon size={20} />} onClick={() => setEditing('new')}>
              Add your first address
            </Button>
          }
        />
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2">
            {addresses.map((a) => (
              <li key={a.id}>
                <Card className={a.isDefault ? 'ring-2 ring-forest-600' : ''}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={a.label === 'Home' ? 'accent' : a.label === 'Work' ? 'info' : 'neutral'}>{a.label}</Badge>
                    {a.isDefault && (
                      <Badge tone="success">
                        <StarIcon size={15} /> Default
                      </Badge>
                    )}
                  </div>
                  <p className="mt-3 flex gap-2 text-lg font-medium text-ink-900">
                    <PinIcon className="mt-1 shrink-0 text-forest-600" size={20} />
                    <span>{a.line1}</span>
                  </p>
                  {a.landmark && <p className="ml-7 text-base text-ink-500">{a.landmark}</p>}
                  <p className="ml-7 text-base text-ink-700">
                    {a.city} – {a.pincode}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-cream-300/70 pt-3">
                    <Button size="sm" variant="ghost" icon={<EditIcon size={18} />} onClick={() => setEditing(a)} aria-label={`Edit ${a.label} address, ${a.line1}`}>
                      Edit
                    </Button>
                    {!a.isDefault && (
                      <Button size="sm" variant="ghost" icon={<StarIcon size={18} />} onClick={() => void makeDefault(a)} aria-label={`Make ${a.label} address, ${a.line1}, the default`}>
                        Set as default
                      </Button>
                    )}
                    <Button size="sm" variant="quiet" className="text-danger-700 hover:bg-danger-50 hover:text-danger-700" icon={<TrashIcon size={18} />} onClick={() => setDeleting(a)} aria-label={`Delete ${a.label} address, ${a.line1}`}>
                      Delete
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          {!canAdd && <p className="mt-4 text-base text-ink-500">You’ve saved the maximum of {MAX} addresses. Delete one to add another.</p>}
        </>
      )}

      <Drawer open={editing !== null} onClose={closeForm} title={editing === 'new' ? 'Add an address' : 'Edit address'} subtitle="We only share it with the organization that collects your donation.">
        {editing !== null && (
          <AddressForm
            key={editing === 'new' ? 'new' : editing.id}
            initial={editing === 'new' ? { ...emptyAddress(), isDefault: addresses.length === 0 } : toInput(editing)}
            onSubmit={(a) => void save(a)}
            onCancel={closeForm}
            submitting={saving}
            serverErrors={serverErrors}
            formError={formError}
            showDefaultToggle={editing === 'new' ? addresses.length > 0 : !editing.isDefault}
          />
        )}
      </Drawer>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => remove(deleting!)}
        tone="danger"
        title="Delete this address?"
        confirmLabel="Delete address"
        message={
          deleting && (
            <>
              <p className="font-medium text-ink-900">{deleting.line1}, {deleting.city}</p>
              {deleting.isDefault && addresses.length > 1 && <p className="mt-2">Your most recently added address will become the default.</p>}
              <p className="mt-2">Addresses used by a pickup that’s still in progress can’t be deleted.</p>
            </>
          )
        }
      />
    </>
  );
}
