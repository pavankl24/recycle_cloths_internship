import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader } from '../../components/PageHeader';
import {
  Alert,
  Button,
  Card,
  ChoiceChips,
  Input,
  SkeletonCard,
  Stepper,
  TagInput,
  Textarea,
  cx,
  useToast,
} from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { formatPhone, timeAgo, useDocumentTitle } from '../../hooks/useMisc';
import { api, ApiError } from '../../lib/api';
import { useEnter } from '../../lib/motion';
import * as v from '../../lib/validators';
import { orgTypeLabel, type CategoryNode, type OrganizationInput, type OrgType, type PrivateOrg } from '../../types';
import { LocateButton } from '../../components/LocateButton';
import { useMyOrg } from './useMyOrg';

const STEPS = [
  { label: 'Organization' },
  { label: 'Contact & location' },
  { label: 'What you accept' },
  { label: 'Review & submit' },
];

/** Which step owns each server field (for jumping to errors after submit). */
const FIELD_STEP: Record<string, number> = {
  type: 0, name: 0, registrationNo: 0, description: 0,
  contactPerson: 1, contactPhone: 1, 'address.line1': 1, 'address.landmark': 1, 'address.pincode': 1, city: 1, serviceCities: 1, website: 1,
  categoryIds: 2, documentUrl: 2,
};

const TYPE_HELP: Record<OrgType, string> = {
  ngo: 'A registered trust, society or Section 8 company.',
  orphanage: 'A child care institution or children’s home.',
  individual: 'A person or family collecting for themselves or a neighbour in need.',
};

const empty = (name = '', phone = ''): OrganizationInput => ({
  type: 'ngo', name: '', registrationNo: '', description: '',
  contactPerson: name, contactPhone: phone,
  address: { line1: '', landmark: '', pincode: '' },
  city: '', serviceCities: [], website: '', documentUrl: '', categoryIds: [],
});

const fromOrg = (o: PrivateOrg): OrganizationInput => ({
  type: o.type,
  name: o.name,
  registrationNo: o.registrationNo ?? '',
  description: o.description ?? '',
  contactPerson: o.contactPerson ?? '',
  contactPhone: o.contactPhone ?? '',
  address: { line1: o.address?.line1 ?? '', landmark: o.address?.landmark ?? '', pincode: o.address?.pincode ?? '' },
  city: o.city,
  serviceCities: o.serviceCities.filter((c) => c !== o.city),
  website: o.website ?? '',
  documentUrl: o.documentUrl ?? '',
  categoryIds: o.categories.map((c) => c.id),
});

function validateStep(step: number, f: OrganizationInput): Record<string, string> {
  if (step === 0) {
    return v.compact({
      name: v.firstError(f.name, v.required('Name is required.'), v.minLength(2, 'Name is required.')),
      registrationNo: f.type === 'individual' && !f.registrationNo.trim() ? undefined : v.firstError(f.registrationNo, v.required('NGO Darpan ID is required for NGOs and orphanages.'), v.darpanId),
      description: v.firstError(f.description, v.minLength(30, 'Write at least 30 characters so donors understand your work.'), v.maxLength(2000, 'Description is too long.')),
    });
  }
  if (step === 1) {
    return v.compact({
      contactPerson: v.required('Contact person is required.')(f.contactPerson),
      contactPhone: v.indianMobile(f.contactPhone),
      'address.line1': v.firstError(f.address.line1, v.minLength(5, 'Enter the building and street.')),
      'address.pincode': v.pincode(f.address.pincode),
      city: v.city(f.city),
      serviceCities: f.serviceCities.map((c) => v.city(c)).find(Boolean),
      website: v.optionalUrl(f.website),
    });
  }
  if (step === 2) {
    return v.compact({
      categoryIds: f.categoryIds.length ? undefined : 'Choose at least one kind of item you accept.',
      documentUrl: v.optionalUrl(f.documentUrl),
    });
  }
  return {};
}

interface Draft {
  form: OrganizationInput;
  step: number;
  savedAt: number;
}

export function Onboarding() {
  useDocumentTitle('Organization profile');
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { org, loading: orgLoading, error: orgError } = useMyOrg();
  const cats = useFetch<{ categories: CategoryNode[] }>('/categories');

  const draftKey = `dr.ngoDraft.${user?.id}`;
  const [form, setForm] = useState<OrganizationInput | null>(null);
  const [step, setStep] = useState(0);
  const stepRef = useEnter<HTMLDivElement>({ x: 16, y: 0 }, [step]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [restored, setRestored] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  // Initialise once: newer local draft > saved organization > empty form.
  useEffect(() => {
    if (orgLoading || form) return;
    let draft: Draft | null = null;
    try {
      draft = JSON.parse(localStorage.getItem(draftKey) ?? 'null') as Draft | null;
    } catch {
      draft = null;
    }
    const orgTime = org ? Date.parse(org.updatedAt) : 0;
    if (draft?.form && draft.savedAt > orgTime) {
      setForm(draft.form);
      setStep(Math.min(draft.step, STEPS.length - 1));
      setRestored(draft.savedAt);
    } else {
      setForm(org ? fromOrg(org) : empty(user?.name, formatPhone(user?.phone ?? null)));
    }
  }, [orgLoading, org, form, draftKey, user]);

  // Autosave progress (debounced) so a closed tab or a dropped connection loses nothing.
  useEffect(() => {
    if (!form) return;
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify({ form, step, savedAt: Date.now() } satisfies Draft));
      } catch {
        // Storage full or blocked: autosave is best-effort.
      }
    }, 400);
    return () => window.clearTimeout(t);
  }, [form, step, draftKey]);

  const discardDraft = () => {
    localStorage.removeItem(draftKey);
    setForm(org ? fromOrg(org) : empty(user?.name, formatPhone(user?.phone ?? null)));
    setStep(0);
    setErrors({});
    setRestored(null);
  };

  const update = (patch: Partial<OrganizationInput>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const updateAddress = (patch: Partial<OrganizationInput['address']>) => setForm((f) => (f ? { ...f, address: { ...f.address, ...patch } } : f));

  function goTo(next: number) {
    setStep(next);
    setErrors({});
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function focusFirstInvalid() {
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus());
  }

  function next() {
    if (!form) return;
    const errs = validateStep(step, form);
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstInvalid();
    goTo(step + 1);
  }

  async function submit() {
    if (!form) return;
    // Re-check every step before sending.
    for (let s = 0; s < 3; s++) {
      const errs = validateStep(s, form);
      if (Object.keys(errs).length) {
        setStep(s);
        setErrors(errs);
        return focusFirstInvalid();
      }
    }
    setSubmitting(true);
    setSubmitError(null);
    const body = {
      ...form,
      registrationNo: form.registrationNo.trim() || null,
      website: form.website.trim() || null,
      documentUrl: form.documentUrl.trim() || null,
      address: { ...form.address, landmark: form.address.landmark.trim() || null },
    };
    try {
      let reopened: string | null = null;
      if (org) {
        reopened = (await api<{ reopened: string | null }>('/organizations/me', { method: 'PUT', body })).reopened;
      } else {
        await api('/organizations', { method: 'POST', body });
      }
      localStorage.removeItem(draftKey);
      await refreshUser().catch(() => undefined);
      toast.success(
        !org
          ? 'Profile submitted! We’ll review it soon.'
          : reopened === 'resubmitted'
            ? 'Resubmitted for review. Thank you for the updates.'
            : reopened === 'identity_changed'
              ? 'Saved. Because the name or Darpan ID changed, we’ll verify you again.'
              : 'Profile saved.',
      );
      navigate('/ngo/status');
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) {
        const fe = err.fieldErrors;
        const first = Math.min(...Object.keys(fe).map((k) => FIELD_STEP[k] ?? FIELD_STEP[k.split('.')[0]!] ?? 3));
        setStep(first);
        setErrors(fe);
        focusFirstInvalid();
      } else {
        setSubmitError(err instanceof ApiError ? err.message : 'Could not submit. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const categoryNames = useMemo(() => {
    const m = new Map<number, string>();
    for (const c of cats.data?.categories ?? []) {
      m.set(c.id, `All ${c.name.toLowerCase()}`);
      for (const ch of c.children) m.set(ch.id, ch.name);
    }
    return m;
  }, [cats.data]);

  if (orgError) return <Alert title="We couldn’t load your organization.">{orgError.message}</Alert>;
  if (!form) return <SkeletonCard lines={6} label="Loading your profile" />;

  const editing = !!org;
  const isVerified = org?.verificationStatus === 'verified';

  return (
    <div ref={topRef} className="scroll-mt-24">
      <PageHeader
        eyebrow={editing ? 'Organization profile' : 'Welcome! Let’s get you verified'}
        title={editing ? 'Edit your profile' : 'Set up your organization'}
        description="Donors see your name, city, description and what you accept. Contact details and documents are only shared with our review team."
      />

      {org?.verificationStatus === 'rejected' && org.rejectionReason && (
        <Alert tone="error" title="What our team asked you to change" className="mb-5">
          {org.rejectionReason}
        </Alert>
      )}
      {restored && (
        <Alert tone="info" className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>We restored your unsaved progress from {timeAgo(new Date(restored).toISOString())}.</span>
            <Button size="sm" variant="ghost" onClick={discardDraft}>
              Discard & start over
            </Button>
          </div>
        </Alert>
      )}

      <Card padding="lg">
        <Stepper steps={STEPS} current={step} onStepClick={goTo} />
        <div ref={stepRef} className="mt-8" key={step}>
          {step === 0 && (
            <StepSection title="About your organization">
              <fieldset>
                <legend className="mb-2 text-base font-semibold">Who receives the donations?</legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(Object.keys(orgTypeLabel) as OrgType[]).map((t) => (
                    <label
                      key={t}
                      className={cx(
                        'flex cursor-pointer flex-col gap-1 rounded-2xl p-4 ring-1 ring-inset transition-colors',
                        'has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest-600',
                        form.type === t ? 'bg-forest-50 ring-2 ring-forest-600' : 'bg-cream-50 ring-cream-300 hover:bg-cream-100',
                      )}
                    >
                      <span className="flex items-center gap-2 font-semibold">
                        <input type="radio" name="orgType" checked={form.type === t} onChange={() => update({ type: t })} className="size-5 accent-forest-700" />
                        {orgTypeLabel[t]}
                      </span>
                      <span className="text-sm text-ink-500">{TYPE_HELP[t]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <Input
                label={form.type === 'individual' ? 'Name to show donors' : 'Organization name'}
                required
                maxLength={160}
                value={form.name}
                onChange={(e) => update({ name: e.target.value })}
                error={errors.name}
                hint={isVerified ? 'Changing the name means our team will verify you again.' : undefined}
              />
              <Input
                label="NGO Darpan ID"
                required={form.type !== 'individual'}
                placeholder="MH/2017/0123456"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={20}
                value={form.registrationNo}
                onChange={(e) => update({ registrationNo: e.target.value })}
                error={errors.registrationNo}
                hint={
                  form.type === 'individual'
                    ? 'Optional for individuals.'
                    : `Your NITI Aayog Darpan Unique ID: state code / year / 7 digits.${isVerified ? ' Changing it means re-verification.' : ''}`
                }
              />
              <Textarea
                label="Tell donors about your work"
                required
                rows={5}
                maxLength={2000}
                showCount
                value={form.description}
                onChange={(e) => update({ description: e.target.value })}
                error={errors.description}
                hint="Who do you help, and how will donated items be used? (at least 30 characters)"
              />
            </StepSection>
          )}

          {step === 1 && (
            <StepSection title="Contact & location">
              <div className="grid gap-5 sm:grid-cols-2">
                <Input label="Contact person" required autoComplete="name" value={form.contactPerson} onChange={(e) => update({ contactPerson: e.target.value })} error={errors.contactPerson} />
                <Input
                  label="Contact mobile"
                  required
                  type="tel"
                  inputMode="tel"
                  maxLength={16}
                  value={form.contactPhone}
                  onChange={(e) => update({ contactPhone: e.target.value })}
                  error={errors.contactPhone}
                  hint="Only shared with our team and donors whose pickup you accept."
                />
              </div>
              <LocateButton
                onLocated={(loc) => {
                  updateAddress({ line1: loc.line1 || form.address.line1, pincode: loc.pincode || form.address.pincode });
                  if (loc.city) update({ city: loc.city });
                }}
              />
              <Input label="Address (building & street)" required autoComplete="street-address" value={form.address.line1} onChange={(e) => updateAddress({ line1: e.target.value })} error={errors['address.line1']} />
              <Input label="Landmark" hint="Optional." value={form.address.landmark} onChange={(e) => updateAddress({ landmark: e.target.value })} error={errors['address.landmark']} />
              <div className="grid gap-5 sm:grid-cols-2">
                <Input label="City" required autoComplete="address-level2" value={form.city} onChange={(e) => update({ city: e.target.value })} error={errors.city} />
                <Input label="PIN code" required inputMode="numeric" maxLength={6} value={form.address.pincode} onChange={(e) => updateAddress({ pincode: e.target.value })} error={errors['address.pincode']} />
              </div>
              <TagInput
                label="Other cities where you can collect"
                hint="Optional. Type a city and press Enter. Your home city is always included."
                value={form.serviceCities}
                onChange={(serviceCities) => update({ serviceCities })}
                lockedValues={form.city.trim() ? [form.city.trim()] : []}
                placeholder="e.g. Mysuru"
                error={errors.serviceCities ?? Object.entries(errors).find(([k]) => k.startsWith('serviceCities'))?.[1]}
              />
              <Input label="Website" type="url" inputMode="url" placeholder="https://" value={form.website} onChange={(e) => update({ website: e.target.value })} error={errors.website} hint="Optional." />
            </StepSection>
          )}

          {step === 2 && (
            <StepSection title="What you accept">
              {cats.loading ? (
                <SkeletonCard lines={3} />
              ) : (
                <div className="space-y-6">
                  {errors.categoryIds && <Alert>{errors.categoryIds}</Alert>}
                  {cats.data?.categories.map((c) => (
                    <ChoiceChips
                      key={c.id}
                      legend={c.name}
                      options={[{ value: String(c.id), label: `All ${c.name.toLowerCase()}` }, ...c.children.map((ch) => ({ value: String(ch.id), label: ch.name }))]}
                      value={form.categoryIds.map(String)}
                      onChange={(vals) => update({ categoryIds: vals.map(Number) })}
                    />
                  ))}
                </div>
              )}
              <Input
                label="Registration document link"
                type="url"
                inputMode="url"
                placeholder="https://drive.google.com/…"
                value={form.documentUrl}
                onChange={(e) => update({ documentUrl: e.target.value })}
                error={errors.documentUrl}
                hint="Optional, but it speeds up review: a view-only link to your registration certificate. Only our team sees it."
              />
            </StepSection>
          )}

          {step === 3 && (
            <StepSection title="Review & submit">
              {isVerified && (
                <Alert tone="warning">You’re verified. Changing the name or Darpan ID will send your profile back for review.</Alert>
              )}
              <ReviewBlock title="Organization" onEdit={() => goTo(0)}>
                <Row k="Type" v={orgTypeLabel[form.type]} />
                <Row k="Name" v={form.name} />
                <Row k="NGO Darpan ID" v={form.registrationNo.replace(/\s+/g, '').toUpperCase() || '—'} />
                <Row k="About" v={form.description} />
              </ReviewBlock>
              <ReviewBlock title="Contact & location" onEdit={() => goTo(1)}>
                <Row k="Contact" v={`${form.contactPerson} · ${form.contactPhone}`} />
                <Row k="Address" v={[form.address.line1, form.address.landmark, `${form.city} – ${form.address.pincode}`].filter(Boolean).join(', ')} />
                <Row k="Collects in" v={[form.city, ...form.serviceCities].filter(Boolean).join(', ')} />
                <Row k="Website" v={form.website || '—'} />
              </ReviewBlock>
              <ReviewBlock title="What you accept" onEdit={() => goTo(2)}>
                <Row k="Items" v={form.categoryIds.map((id) => categoryNames.get(id) ?? `#${id}`).join(', ')} />
                <Row k="Document" v={form.documentUrl || 'Not provided'} />
              </ReviewBlock>
              {submitError && <Alert>{submitError}</Alert>}
            </StepSection>
          )}
        </div>

        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-cream-300/70 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {step > 0 && (
              <Button variant="quiet" onClick={() => goTo(step - 1)} disabled={submitting}>
                ← Back
              </Button>
            )}
          </div>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <p className="text-center text-sm text-ink-500 sm:mr-2" aria-live="polite">
              Progress saved on this device
            </p>
            {step < STEPS.length - 1 ? (
              <Button onClick={next} size="lg">
                Continue
              </Button>
            ) : (
              <Button onClick={() => void submit()} loading={submitting} size="lg">
                {!editing ? 'Submit for review' : org?.verificationStatus === 'rejected' ? 'Resubmit for review' : 'Save changes'}
              </Button>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

function StepSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-5">
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function ReviewBlock({ title, onEdit, children }: { title: string; onEdit: () => void; children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-cream-100 p-4 ring-1 ring-inset ring-cream-300/70 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold">{title}</h3>
        <Button size="sm" variant="ghost" onClick={onEdit} aria-label={`Edit ${title}`}>
          Edit
        </Button>
      </div>
      <dl className="mt-2 space-y-2">{children}</dl>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-sm font-semibold text-ink-500">{k}</dt>
      <dd className="whitespace-pre-line break-words text-base text-ink-900">{v}</dd>
    </div>
  );
}
