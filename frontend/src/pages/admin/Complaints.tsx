import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DonationStatusBadge, complaintStatusMeta, donationStatusMeta } from '../../components/donations/shared';
import { EmptyQueueArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Badge, Button, Card, Drawer, EmptyState, Pagination, Select, SkeletonCard, Tabs, Textarea, cx, tabPanelProps, useTabsId, useToast } from '../../components/ui';
import { qs, useFetch } from '../../hooks/useFetch';
import { formatDateTime, formatPhone, timeAgo, useDocumentTitle } from '../../hooks/useMisc';
import { api, ApiError } from '../../lib/api';
import { complaintTypeLabel, type AdminComplaintDetail, type Complaint, type ComplaintStatus, type ComplaintType, type Page } from '../../types';

const TABS: { id: ComplaintStatus; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'in_review', label: 'In review' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'dismissed', label: 'Dismissed' },
];

/** Admin complaint queue (oldest open first) with a review drawer. */
export function Complaints() {
  useDocumentTitle('Complaints');
  const tabsId = useTabsId();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get('status')) ? params.get('status') : 'open') as ComplaintStatus;
  const type = params.get('type') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const { data, loading, error, reload } = useFetch<Page<Complaint> & { counts: Record<ComplaintStatus, number> }>(
    `/admin/complaints${qs({ status: tab, type, page, pageSize: 12 })}`,
  );
  const open = params.get('open');
  const set = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k);
    setParams(p, { replace: true });
  };

  return (
    <>
      <PageHeader title="Complaints" description="Problems reported by donors and NGOs. A complaint puts an in-progress donation on hold (Disputed) until it’s resolved." />
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          <Tabs label="Complaints by status" idBase={tabsId} value={tab} onChange={(id) => set({ status: id, page: '' })} items={TABS.map((t) => ({ ...t, count: data?.counts[t.id] }))} />
        </div>
        <Select
          className="w-full sm:w-56"
          label="Type"
          placeholder="All types"
          value={type}
          onChange={(e) => set({ type: e.target.value, page: '' })}
          options={(Object.keys(complaintTypeLabel) as ComplaintType[]).map((t) => ({ value: t, label: complaintTypeLabel[t] }))}
        />
      </div>
      <div {...tabPanelProps(tabsId, tab)} className="outline-none" aria-busy={loading}>
        {error ? (
          <Alert>{error.message}</Alert>
        ) : loading && !data ? (
          <SkeletonCard lines={3} />
        ) : data && data.items.length === 0 ? (
          <EmptyState illustration={<EmptyQueueArt />} title={tab === 'open' ? 'No open complaints 🎉' : 'Nothing here'} description="Reported problems appear here." />
        ) : data ? (
          <>
            <ul className="grid gap-3 md:grid-cols-2">
              {data.items.map((c) => (
                <li key={c.id}>
                  <Card interactive padding="none" className="relative">
                    <button type="button" onClick={() => set({ open: c.id })} className="block w-full p-4 text-left sm:p-5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={complaintStatusMeta[c.status].tone} dot>
                          {complaintStatusMeta[c.status].label}
                        </Badge>
                        <Badge tone="neutral">{complaintTypeLabel[c.type]}</Badge>
                        <span className="text-sm text-ink-500">{timeAgo(c.createdAt)}</span>
                      </div>
                      <p className="mt-2 line-clamp-2 text-base">{c.description}</p>
                      <p className="mt-1 text-sm text-ink-500">
                        By {c.raisedByRole === 'donor' ? `donor ${c.donorName}` : (c.organization?.name ?? 'the NGO')}
                        {c.raisedByRole === 'donor' && c.organization && ` · about ${c.organization.name}`}
                      </p>
                    </button>
                  </Card>
                </li>
              ))}
            </ul>
            <div className="mt-6">
              <Pagination page={data.page} totalPages={data.totalPages} onChange={(p) => set({ page: String(p) })} />
            </div>
          </>
        ) : null}
      </div>
      <ComplaintDrawer id={open} onClose={() => set({ open: '' })} onChanged={reload} />
    </>
  );
}

function ComplaintDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => Promise<void> }) {
  const { data, error, setData } = useFetch<AdminComplaintDetail>(id ? `/admin/complaints/${id}` : null);
  const d = data?.complaint.id === id ? data : null;
  const c = d?.complaint;
  return (
    <Drawer
      open={id !== null}
      onClose={onClose}
      width="lg"
      title={c ? complaintTypeLabel[c.type] : 'Complaint'}
      subtitle={c && <Badge tone={complaintStatusMeta[c.status].tone} dot>{complaintStatusMeta[c.status].label}</Badge>}
    >
      {error ? (
        <Alert>{error.message}</Alert>
      ) : !d || !c ? (
        <SkeletonCard lines={5} />
      ) : (
        <div className="space-y-5">
          <section>
            <p className="text-sm text-ink-500">
              Reported {formatDateTime(c.createdAt)} by {c.raisedByRole === 'donor' ? 'the donor' : 'the organization'}
            </p>
            <blockquote className="mt-2 rounded-xl bg-cream-200/70 px-4 py-3 text-base ring-1 ring-inset ring-cream-300/70">{c.description}</blockquote>
          </section>
          <section className="grid gap-4 sm:grid-cols-2">
            <Party title="Donor" lines={[d.donor.name, d.donor.email, d.donor.phone ? formatPhone(d.donor.phone) : null]} highlight={c.raisedByRole === 'donor'} />
            <Party
              title="Organization"
              lines={d.organization ? [d.organization.name, d.organization.contactPerson, d.organization.email, d.organization.phone ? formatPhone(d.organization.phone) : null] : ['—']}
              highlight={c.raisedByRole === 'ngo'}
            />
          </section>
          <section className="flex flex-wrap items-center gap-2 text-base">
            <span className="font-semibold">Donation:</span>
            <DonationStatusBadge status={c.donationStatus} />
            {c.previousDonationStatus && <span className="text-ink-500">(was {donationStatusMeta[c.previousDonationStatus].label} before the complaint)</span>}
            <Link to={`/admin/donations?open=${c.donationId}`} className="font-semibold text-forest-700 underline">
              Open donation
            </Link>
          </section>
          {d.related.length > 0 && (
            <Alert tone="info" title={`${d.related.length} other complaint${d.related.length > 1 ? 's' : ''} on this donation`}>
              Closing this one closes every open complaint on the donation together.
            </Alert>
          )}
          {c.resolutionNote && (
            <section>
              <h3 className="font-semibold">Resolution</h3>
              <p className="text-base text-ink-700">“{c.resolutionNote}”</p>
              <p className="text-sm text-ink-500">
                {c.admin?.name ?? 'Admin'} · {c.resolvedAt && formatDateTime(c.resolvedAt)} · donation {c.donationOutcome === 'cancel' ? 'cancelled' : 'restored'}
              </p>
            </section>
          )}
          {(c.status === 'open' || c.status === 'in_review') && (
            <ActionForm
              c={c}
              onDone={async (next) => {
                setData(next);
                await onChanged();
              }}
            />
          )}
        </div>
      )}
    </Drawer>
  );
}

function Party({ title, lines, highlight }: { title: string; lines: (string | null)[]; highlight: boolean }) {
  return (
    <div className={cx('rounded-2xl p-4 ring-1', highlight ? 'bg-saffron-50 ring-saffron-300' : 'bg-cream-50 ring-cream-300/70')}>
      <p className="text-sm font-semibold uppercase tracking-wide text-ink-500">
        {title} {highlight && '· reported it'}
      </p>
      {lines.filter(Boolean).map((l, i) => (
        <p key={i} className={i === 0 ? 'font-semibold' : 'text-base text-ink-700'}>
          {l}
        </p>
      ))}
    </div>
  );
}

function ActionForm({ c, onDone }: { c: Complaint; onDone: (next: AdminComplaintDetail) => Promise<void> }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [outcome, setOutcome] = useState<'restore' | 'cancel'>('restore');
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const disputed = c.donationStatus === 'DISPUTED';

  async function act(action: 'start_review' | 'resolve' | 'dismiss', e?: FormEvent) {
    e?.preventDefault();
    if (action !== 'start_review' && note.trim().length < 5) {
      setErrors({ resolutionNote: 'Write a resolution note (at least 5 characters). Both parties will see it.' });
      return;
    }
    setBusy(action);
    setErrors({});
    try {
      const next = await api<AdminComplaintDetail>(`/admin/complaints/${c.id}`, {
        method: 'PATCH',
        body: { action, resolutionNote: note.trim() || undefined, donationOutcome: action === 'start_review' ? undefined : outcome },
      });
      toast.success(action === 'start_review' ? 'Review started. Both parties were told.' : action === 'resolve' ? 'Complaint resolved.' : 'Complaint dismissed.');
      setNote('');
      await onDone(next);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <form onSubmit={(e) => void act('resolve', e)} noValidate className="space-y-4 rounded-2xl bg-cream-100 p-4 ring-1 ring-cream-300/70">
      <h3 className="font-display text-lg font-semibold">Take action</h3>
      {c.status === 'open' && (
        <Button variant="secondary" onClick={() => void act('start_review')} loading={busy === 'start_review'} disabled={!!busy && busy !== 'start_review'}>
          Start review
        </Button>
      )}
      <Textarea label="Resolution note" required rows={3} maxLength={1000} showCount value={note} onChange={(e) => setNote(e.target.value)} error={errors.resolutionNote} hint="Both parties will see this." />
      {disputed ? (
        <fieldset>
          <legend className="mb-2 text-base font-semibold">What happens to the donation?</legend>
          {(
            [
              ['restore', `Restore it to “${c.previousDonationStatus ? donationStatusMeta[c.previousDonationStatus].label : 'previous status'}” and let it continue`],
              ['cancel', 'Cancel the donation'],
            ] as const
          ).map(([v, label]) => (
            <label key={v} className="flex min-h-11 items-center gap-3 text-base">
              <input type="radio" name="outcome" className="size-5 accent-forest-700" checked={outcome === v} onChange={() => setOutcome(v)} />
              {label}
            </label>
          ))}
          {errors.donationOutcome && <p className="text-sm text-danger-600">{errors.donationOutcome}</p>}
        </fieldset>
      ) : (
        <p className="text-sm text-ink-500">This donation isn’t on hold (it was already finished or closed), so its status won’t change.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy === 'resolve'} disabled={!!busy && busy !== 'resolve'}>
          Resolve
        </Button>
        <Button variant="quiet" onClick={() => void act('dismiss')} loading={busy === 'dismiss'} disabled={!!busy && busy !== 'dismiss'}>
          Dismiss
        </Button>
      </div>
    </form>
  );
}
