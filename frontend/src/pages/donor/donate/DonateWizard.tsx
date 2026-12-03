import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { DonationStatusBadge, ItemList } from '../../../components/donations/shared';
import { ArrowLeftIcon, PinIcon } from '../../../components/icons';
import { PageHeader } from '../../../components/PageHeader';
import { Alert, Button, Card, CardHeader, PageSkeleton, Stepper, useToast } from '../../../components/ui';
import { useFetch } from '../../../hooks/useFetch';
import { timeAgo, useDocumentTitle } from '../../../hooks/useMisc';
import { api, ApiError } from '../../../lib/api';
import { servesCity } from '../../../components/donations/DonateToOrg';
import type { Address, CategoryNode, DonationDetail, DonationItem, PublicOrg } from '../../../types';
import { AddressStep } from './AddressStep';
import { ChooseNgoStep, type ChosenOrg } from './ChooseNgoStep';
import { ItemsStep, emptyRow, rowsFromItems, rowsToInput, validateItems, type ItemRow } from './ItemsStep';

const FULL_STEPS = [
  { label: 'Add items' },
  { label: 'Pickup address' },
  { label: 'Choose NGO' },
  { label: 'Review & send' },
];
const RESEND_STEPS = [{ label: 'Choose a new NGO' }, { label: 'Review & send' }];

/**
 * "Donate" wizard. The donation is saved as a DRAFT when leaving steps 1 and 2,
 * so the donor can stop and come back (/donor/donate/:id?step=n).
 * A REJECTED or EXPIRED donation re-enters at "Choose a new NGO".
 */
export function DonateWizard() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const existing = useFetch<{ donation: DonationDetail }>(id ? `/donations/${id}` : null);
  const categoriesF = useFetch<{ categories: CategoryNode[] }>('/categories');
  const addressesF = useFetch<{ addresses: Address[] }>('/addresses');
  // Started from an organization's page: /donor/donate?org=<id>&address=<id>
  const targetId = params.get('org');
  const addressParam = params.get('address');
  const targetF = useFetch<{ organization: PublicOrg }>(targetId ? `/organizations/${targetId}` : null);
  const target = targetF.data?.organization ?? null;
  const categories = categoriesF.data?.categories ?? [];

  const [rows, setRows] = useState<ItemRow[]>(() => [emptyRow()]);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [extraAddresses, setExtraAddresses] = useState<Address[]>([]);
  const [note, setNote] = useState('');
  const [org, setOrg] = useState<ChosenOrg | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'next' | 'exit' | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(!id);

  const donation = existing.data?.donation;
  const resend = !!donation && (donation.status === 'REJECTED' || donation.status === 'EXPIRED');
  const steps = resend ? RESEND_STEPS : FULL_STEPS;
  const step = Math.min(steps.length - 1, Math.max(0, Number(params.get('step')) || 0));
  // Logical step (0–3) regardless of mode.
  const logical = resend ? step + 2 : step;
  useDocumentTitle(resend ? 'Choose another organization' : 'Donate items');

  // Load an existing draft (or a donation being re-sent) into the form once.
  useEffect(() => {
    if (hydrated || !donation) return;
    if (!['DRAFT', 'REJECTED', 'EXPIRED'].includes(donation.status)) {
      navigate(`/donor/donations/${donation.id}`, { replace: true });
      return;
    }
    setRows(rowsFromItems(donation.items));
    setAddressId(donation.pickupAddress?.id ?? null);
    setNote(donation.preferredNote ?? '');
    setSavedAt(donation.updatedAt);
    setHydrated(true);
  }, [donation, hydrated, navigate]);

  const addresses = useMemo(() => {
    const list = [...(addressesF.data?.addresses ?? [])];
    for (const a of extraAddresses) if (!list.some((x) => x.id === a.id)) list.push(a);
    return list;
  }, [addressesF.data, extraAddresses]);

  // New donations start with an address the chosen organization (if any) collects from,
  // else the default pickup address.
  useEffect(() => {
    if (hydrated && addressId === null && !donation?.pickupAddress && addresses.length) {
      const fromLink = addresses.find((a) => a.id === addressParam);
      const reachable = target ? addresses.filter((a) => servesCity(target, a.city)) : [];
      const pick = fromLink ?? reachable.find((a) => a.isDefault) ?? reachable[0] ?? addresses.find((a) => a.isDefault) ?? addresses[0];
      setAddressId(pick!.id);
    }
  }, [hydrated, addressId, addresses, donation, addressParam, target]);

  // On "Choose NGO", the organization the donor came from is chosen already,
  // when it collects from the selected address and wasn't tried before.
  useEffect(() => {
    if (logical !== 2 || org || !target) return;
    const city = (addresses.find((a) => a.id === addressId) ?? donation?.pickupAddress)?.city;
    const tried = donation?.requests.some((r) => r.organization.id === target.id);
    if (city && servesCity(target, city) && !tried) setOrg(target);
  }, [logical, org, target, addresses, addressId, donation]);

  // Keeps ?org= and ?address= while moving between steps.
  const goTo = (s: number) => {
    setErrors({});
    setFormError(null);
    setParams((p) => {
      const next = new URLSearchParams(p);
      next.set('step', String(s));
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const focusFirstError = () =>
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus?.());

  /** Saves the draft (create or replace). Returns the donation id, or null on error. */
  async function saveDraft(): Promise<string | null> {
    const body = { items: rowsToInput(rows), pickupAddressId: addressId, preferredNote: note.trim() || null };
    try {
      const res = id
        ? await api<{ donation: DonationDetail }>(`/donations/${id}`, { method: 'PUT', body })
        : await api<{ donation: DonationDetail }>('/donations', { method: 'POST', body });
      setSavedAt(res.donation.updatedAt);
      return res.donation.id;
    } catch (err) {
      if (err instanceof ApiError) {
        const fe = err.fieldErrors;
        setErrors(fe);
        if (Object.keys(fe).some((k) => k.startsWith('items')) && logical !== 0) goTo(0);
        setFormError(Object.keys(fe).length ? 'Please fix the highlighted fields.' : err.message);
      } else setFormError('Could not save your donation. Please try again.');
      focusFirstError();
      return null;
    }
  }

  async function next() {
    setFormError(null);
    if (logical === 0) {
      const e = validateItems(rows);
      setErrors(e);
      if (Object.keys(e).length) return focusFirstError();
      setBusy('next');
      const savedId = await saveDraft();
      setBusy(null);
      if (!savedId) return;
      if (!id) {
        toast.success('Draft saved. You can come back to it any time.');
        navigate(`/donor/donate/${savedId}?step=1${targetId ? `&org=${targetId}` : ''}`, { replace: true });
      } else goTo(1);
    } else if (logical === 1) {
      if (!addressId) {
        setErrors({ pickupAddressId: 'Choose or add a pickup address.' });
        return focusFirstError();
      }
      setBusy('next');
      const savedId = await saveDraft();
      setBusy(null);
      if (savedId) goTo(2);
    } else if (logical === 2) {
      if (!org) {
        setErrors({ orgId: 'Choose an organization to continue.' });
        return focusFirstError();
      }
      goTo(step + 1);
    } else {
      await send();
    }
  }

  async function send() {
    if (!id || !org) return;
    setBusy('next');
    try {
      await api(`/donations/${id}/request`, { method: 'POST', body: { orgId: org.id } });
      toast.success(`Request sent to ${org.name}. We’ll let you know when they reply.`);
      navigate(`/donor/donations/${id}`);
    } catch (err) {
      const message = err instanceof ApiError ? (err.fieldErrors.orgId ?? err.fieldErrors.pickupAddressId ?? err.message) : 'Could not send the request.';
      setFormError(message);
      focusFirstError();
    } finally {
      setBusy(null);
    }
  }

  async function saveAndExit() {
    if (logical === 0 && Object.keys(validateItems(rows)).length) {
      setErrors(validateItems(rows));
      return focusFirstError();
    }
    setBusy('exit');
    const savedId = await saveDraft();
    setBusy(null);
    if (savedId) {
      toast.success('Draft saved.');
      navigate('/donor/donations?status=DRAFT');
    }
  }

  if ((id && (existing.loading || !hydrated) && !existing.error) || categoriesF.loading) return <PageSkeleton />;
  if (existing.error) {
    return (
      <Alert title="We couldn’t open this donation.">
        {existing.error.message} <Link to="/donor/donations" className="font-semibold underline">Back to my donations</Link>
      </Alert>
    );
  }

  const selectedAddress = addresses.find((a) => a.id === addressId) ?? donation?.pickupAddress ?? null;
  const pickupCity = selectedAddress?.city ?? '';
  const nameOf = (categoryId: number) => {
    for (const c of categories) {
      if (c.id === categoryId) return { categoryName: c.name, parentName: null };
      const ch = c.children.find((x) => x.id === categoryId);
      if (ch) return { categoryName: ch.name, parentName: c.name };
    }
    return { categoryName: 'Item', parentName: null };
  };
  const reviewItems: DonationItem[] = rowsToInput(rows).map((r, i) => ({ id: String(i), ...r, ...nameOf(r.categoryId) }));
  const triedOrgIds = donation?.requests.map((r) => r.organization.id) ?? [];
  const lastRequest = donation?.requests.at(-1);

  return (
    <>
      <Link to={donation ? `/donor/donations/${donation.id}` : '/donor'} className="mb-4 inline-flex items-center gap-1.5 font-semibold text-forest-700 hover:text-forest-900">
        <ArrowLeftIcon size={18} /> {donation ? 'Back to donation' : 'Back'}
      </Link>
      <PageHeader
        title={resend ? 'Choose another organization' : 'Donate items'}
        description={
          resend
            ? 'Your items and pickup address stay the same. Pick a new organization to send them to.'
            : 'Tell us what you’d like to give. It takes about two minutes, and pickup is free.'
        }
        actions={donation && <DonationStatusBadge status={donation.status} className="self-start" />}
      />

      {resend && lastRequest && (
        <Alert tone="warning" className="mb-6" title={donation.status === 'REJECTED' ? `${lastRequest.organization.name} couldn’t take it` : `${lastRequest.organization.name} didn’t respond in time`}>
          {donation.status === 'REJECTED' && lastRequest.rejectionReason ? `Their reason: “${lastRequest.rejectionReason}”` : 'Requests expire if an organization doesn’t reply within 5 days.'}
        </Alert>
      )}

      {target && !resend && (
        <Alert tone="info" className="mb-6" title={`Donating to ${target.name}`}>
          They pick up in {[target.city, ...target.serviceCities.filter((c) => c !== target.city)].join(', ')}
          {target.categories.length > 0 && <> and accept {target.categories.map((c) => c.name).join(', ')}</>}. Add items they accept; you’ll confirm them as
          your organization on the “Choose NGO” step.
        </Alert>
      )}
      {target && !resend && logical === 1 && selectedAddress && !servesCity(target, selectedAddress.city) && (
        <Alert tone="warning" className="mb-6" title={`${target.name} doesn’t pick up in ${selectedAddress.city}`}>
          Choose an address in {target.city}, or continue with this one and pick another organization that collects there.
        </Alert>
      )}

      <div className="mb-8">
        <Stepper steps={steps} current={step} onStepClick={goTo} />
      </div>

      {formError && (
        <Alert className="mb-5" title={formError} />
      )}

      <section aria-label={steps[step]!.label}>
        {logical === 0 && <ItemsStep rows={rows} onChange={setRows} categories={categories} errors={errors} />}
        {logical === 1 && (
          <AddressStep
            addresses={addresses}
            loading={addressesF.loading}
            onAddressAdded={(a) => {
              setExtraAddresses((list) => [...list, a]);
              setAddressId(a.id);
              void addressesF.reload();
            }}
            selectedId={addressId}
            onSelect={setAddressId}
            note={note}
            onNoteChange={setNote}
            error={errors.pickupAddressId}
          />
        )}
        {logical === 2 && id && (
          <ChooseNgoStep
            donationId={id}
            pickupCity={pickupCity}
            categories={categories}
            triedOrgIds={triedOrgIds}
            selected={org}
            onSelect={(o) => {
              setOrg(o);
              setErrors({});
            }}
            error={errors.orgId}
          />
        )}
        {logical === 3 && (
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title="Items" action={!resend && <Button size="sm" variant="ghost" onClick={() => goTo(0)}>Edit</Button>} />
              <ItemList items={reviewItems} />
            </Card>
            <div className="space-y-5">
              <Card>
                <CardHeader title="Pickup from" action={!resend && <Button size="sm" variant="ghost" onClick={() => goTo(1)}>Change</Button>} />
                {selectedAddress && (
                  <p className="flex gap-2 text-base">
                    <PinIcon size={20} className="mt-0.5 shrink-0 text-forest-600" />
                    <span>
                      {selectedAddress.line1}
                      {selectedAddress.landmark && <>, {selectedAddress.landmark}</>}
                      <br />
                      {selectedAddress.city} – {selectedAddress.pincode}
                    </span>
                  </p>
                )}
                {note.trim() && <p className="mt-3 rounded-xl bg-cream-200/70 px-3 py-2 text-base text-ink-700">“{note.trim()}”</p>}
              </Card>
              <Card tone="forest">
                <CardHeader title="Sending to" action={<Button size="sm" variant="ghost" onClick={() => goTo(step - 1)}>Change</Button>} />
                {org && (
                  <>
                    <p className="font-display text-xl font-semibold">{org.name}</p>
                    {org.matchReason && <p className="mt-1 text-base text-forest-800">{org.matchReason}</p>}
                  </>
                )}
                <p className="mt-3 text-base text-ink-700">
                  They have 5 days to accept or decline. Your full address and phone number are shared only if they accept.
                </p>
              </Card>
            </div>
          </div>
        )}
      </section>

      {/* Actions */}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 -mx-4 mt-8 border-t border-cream-300/70 bg-cream-100/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none">
        <div className="flex flex-wrap items-center gap-3">
          {step > 0 && (
            <Button variant="quiet" onClick={() => goTo(step - 1)} disabled={!!busy}>
              Back
            </Button>
          )}
          <p className="mr-auto hidden text-sm text-ink-500 sm:block" aria-live="polite">
            {savedAt && !resend ? `Draft saved ${timeAgo(savedAt)}` : ''}
          </p>
          {!resend && logical < 3 && (
            <Button variant="secondary" onClick={() => void saveAndExit()} loading={busy === 'exit'} disabled={busy === 'next'}>
              Save & finish later
            </Button>
          )}
          <Button onClick={() => void next()} loading={busy === 'next'} disabled={busy === 'exit'} size={logical === 3 ? 'lg' : 'md'} className="flex-1 sm:flex-none">
            {logical === 3 ? 'Send request' : 'Continue'}
          </Button>
        </div>
      </div>
    </>
  );
}
