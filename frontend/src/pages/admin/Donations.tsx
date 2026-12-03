import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DonationStatusBadge, DonationTimeline, ItemList, donationStatusMeta } from '../../components/donations/shared';
import { DocIcon, SearchIcon } from '../../components/icons';
import { NoResultsArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Badge, Button, Card, Drawer, EmptyState, Input, Pagination, Select, SkeletonCard, cx, useToast } from '../../components/ui';
import { qs, useFetch } from '../../hooks/useFetch';
import { formatDateTime, formatPhone, useDebounced, useDocumentTitle } from '../../hooks/useMisc';
import { api, apiDownload, ApiError } from '../../lib/api';
import { fmtDateIst, fmtSlot } from '../../lib/time';
import { complaintTypeLabel, type AdminDonationDetail, type AdminDonationRow, type DonationStatus, type Page } from '../../types';

const STATUSES: DonationStatus[] = ['REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED', 'DISTRIBUTED', 'DISPUTED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'DRAFT'];

type Res = Page<AdminDonationRow> & { totals: { donations: number; items: number; byStatus: Record<string, number> } };

/** Admin donations monitor (flagged donations first). */
export function Donations() {
  useDocumentTitle('Donations');
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [donor, setDonor] = useState(params.get('donor') ?? '');
  const [city, setCity] = useState(params.get('city') ?? '');
  const dSearch = useDebounced(search.trim());
  const dDonor = useDebounced(donor.trim());
  const dCity = useDebounced(city.trim());
  const set = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k);
    if (!('page' in next)) p.delete('page');
    setParams(p, { replace: true });
  };
  useEffect(() => {
    if (dSearch !== (params.get('search') ?? '') || dDonor !== (params.get('donor') ?? '') || dCity !== (params.get('city') ?? '')) {
      set({ search: dSearch, donor: dDonor, city: dCity });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dSearch, dDonor, dCity]);

  const f = {
    status: params.get('status') ?? '',
    city: params.get('city') ?? '',
    donor: params.get('donor') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    search: params.get('search') ?? '',
    flagged: params.get('flagged') ?? '',
    orgId: params.get('orgId') ?? '',
  };
  const page = Math.max(1, Number(params.get('page')) || 1);
  const { data, loading, error, reload } = useFetch<Res>(`/admin/donations${qs({ ...f, page, pageSize: 15 })}`);
  const open = params.get('open');

  return (
    <>
      <PageHeader
        title="Donations"
        description="Every donation on the platform. Flagged ones (e.g. their NGO was suspended) are listed first."
        actions={
          <Button variant="secondary" icon={<DocIcon size={20} />} onClick={() => void apiDownload(`/admin/reports/donations.csv${qs(f)}`, 'donations.csv').catch((e) => toast.error(e instanceof ApiError ? e.message : 'Export failed.'))}>
            Export CSV
          </Button>
        }
      />
      <section aria-label="Filters" className="mb-5 grid gap-4 rounded-3xl bg-cream-50 p-4 shadow-soft ring-1 ring-cream-300/70 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
        <Input label="Search" type="search" placeholder="NGO, donor, item, city or ID" value={search} onChange={(e) => setSearch(e.target.value)} leading={<SearchIcon size={20} />} />
        <Select label="Status" placeholder="Any status" value={f.status} onChange={(e) => set({ status: e.target.value })} options={STATUSES.map((s) => ({ value: s, label: donationStatusMeta[s].label }))} />
        <Input label="Donor" placeholder="Name or email" value={donor} onChange={(e) => setDonor(e.target.value)} />
        <Input label="City" placeholder="Pickup city" value={city} onChange={(e) => setCity(e.target.value)} />
        <Input label="Created from" type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} />
        <Input label="Created to" type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} />
        <label className="flex min-h-12 items-center gap-3 self-end rounded-xl px-1 text-base font-semibold">
          <input type="checkbox" className="size-5 accent-forest-700" checked={f.flagged === 'true'} onChange={(e) => set({ flagged: e.target.checked ? 'true' : '' })} />
          Flagged for review only
        </label>
        {f.orgId && (
          <div className="self-end">
            <Button size="sm" variant="ghost" onClick={() => set({ orgId: '' })}>
              Clear organization filter
            </Button>
          </div>
        )}
      </section>

      {error ? (
        <Alert>{error.message}</Alert>
      ) : loading && !data ? (
        <div className="grid gap-3">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
      ) : data && data.items.length === 0 ? (
        <EmptyState illustration={<NoResultsArt />} title="No donations match" description="Try other filters." />
      ) : data ? (
        <div aria-busy={loading}>
          <p className="mb-3 text-base text-ink-500">
            {data.totals.donations.toLocaleString('en-IN')} donations · {data.totals.items.toLocaleString('en-IN')} items
            {Object.keys(data.totals.byStatus).length > 0 && (
              <span className="ml-1">
                ({Object.entries(data.totals.byStatus).map(([s, n]) => `${donationStatusMeta[s as DonationStatus]?.label ?? s} ${n}`).join(' · ')})
              </span>
            )}
          </p>
          <div className="hidden overflow-x-auto rounded-2xl bg-cream-50 shadow-soft ring-1 ring-cream-300/70 lg:block">
            <table className="w-full text-left text-base">
              <thead className="border-b border-cream-300/70 text-sm uppercase tracking-wide text-ink-500">
                <tr>
                  {['Donation', 'Donor', 'Organization', 'Status', 'Created', ''].map((h) => (
                    <th key={h} scope="col" className="px-4 py-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-300/60">
                {data.items.map((d) => (
                  <tr key={d.id} className={cx('hover:bg-cream-100/70', d.flaggedAt && 'bg-saffron-50/60')}>
                    <td className="max-w-xs px-4 py-3">
                      <p className="font-semibold">{d.itemCount} items · {d.city ?? '—'}</p>
                      <p className="truncate text-sm text-ink-500" title={d.itemsSummary}>{d.itemsSummary}</p>
                    </td>
                    <td className="px-4 py-3">{d.donor.name}</td>
                    <td className="px-4 py-3">{d.organization?.name ?? '—'}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <DonationStatusBadge status={d.status} />
                        {d.flaggedAt && <Badge tone="warning">Flagged</Badge>}
                        {d.openComplaints > 0 && <Badge tone="danger">{d.openComplaints} complaint{d.openComplaints > 1 ? 's' : ''}</Badge>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{fmtDateIst(d.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => set({ open: d.id, page: String(page) })}>
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="grid gap-3 lg:hidden">
            {data.items.map((d) => (
              <li key={d.id}>
                <Card padding="sm" className={cx(d.flaggedAt && 'ring-2 ring-saffron-300')}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <DonationStatusBadge status={d.status} />
                    {d.flaggedAt && <Badge tone="warning">Flagged</Badge>}
                    {d.openComplaints > 0 && <Badge tone="danger">Complaint</Badge>}
                  </div>
                  <p className="mt-2 font-semibold">
                    {d.itemCount} items · {d.donor.name} → {d.organization?.name ?? '—'}
                  </p>
                  <p className="text-sm text-ink-500">
                    {d.city ?? '—'} · {fmtDateIst(d.createdAt)}
                  </p>
                  <Button size="sm" variant="ghost" className="mt-2" onClick={() => set({ open: d.id, page: String(page) })}>
                    View details
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
          <div className="mt-6">
            <Pagination page={data.page} totalPages={data.totalPages} onChange={(p) => set({ page: String(p) })} />
          </div>
        </div>
      ) : null}

      <DonationDrawer id={open} onClose={() => set({ open: '', page: String(page) })} onChanged={reload} />
    </>
  );
}

function DonationDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const { data, error, setData } = useFetch<{ donation: AdminDonationDetail }>(id ? `/admin/donations/${id}` : null);
  const d = data?.donation.id === id ? data?.donation : null;

  async function clearFlag() {
    try {
      setData(await api<{ donation: AdminDonationDetail }>(`/admin/donations/${id}/clear-flag`, { method: 'PATCH' }));
      toast.success('Flag cleared.');
      await onChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not clear the flag.');
    }
  }

  return (
    <Drawer open={id !== null} onClose={onClose} width="lg" title={d ? `${d.itemCount} items · ${d.city ?? ''}` : 'Donation'} subtitle={d && <DonationStatusBadge status={d.status} />}>
      {error ? (
        <Alert>{error.message}</Alert>
      ) : !d ? (
        <SkeletonCard lines={5} />
      ) : (
        <div className="space-y-5">
          {d.flaggedAt && (
            <Alert tone="warning" title="Flagged for review">
              {d.flagReason}{' '}
              <button type="button" className="font-semibold underline" onClick={() => void clearFlag()}>
                Clear flag
              </button>
            </Alert>
          )}
          <dl className="grid gap-3 text-base sm:grid-cols-2">
            <div>
              <dt className="text-sm font-semibold uppercase tracking-wide text-ink-500">Donor</dt>
              <dd>
                {d.donor.name}
                <br />
                <span className="text-ink-500">{d.donor.email}</span>
                {d.donor.phone && <span className="block text-ink-500">{formatPhone(d.donor.phone)}</span>}
              </dd>
            </div>
            <div>
              <dt className="text-sm font-semibold uppercase tracking-wide text-ink-500">Organization</dt>
              <dd>{d.organization?.name ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-sm font-semibold uppercase tracking-wide text-ink-500">Pickup</dt>
              <dd>
                {d.pickupAddress ? `${d.pickupAddress.line1}, ${d.pickupAddress.city} ${d.pickupAddress.pincode}` : '—'}
                {d.scheduledStart && d.scheduledEnd && <span className="block text-ink-500">{fmtSlot(d.scheduledStart, d.scheduledEnd)}</span>}
              </dd>
            </div>
            <div>
              <dt className="text-sm font-semibold uppercase tracking-wide text-ink-500">Outcome</dt>
              <dd>
                {d.distributedAt ? `Distributed ${fmtDateIst(d.distributedAt)}` : '—'}
                {d.beneficiariesHelped !== null && ` · ${d.beneficiariesHelped} helped`}
                {d.rating && <span className="block text-ink-500">Rated {d.rating.score}★</span>}
              </dd>
            </div>
          </dl>
          <section>
            <h3 className="mb-2 font-semibold">Items</h3>
            <ItemList items={d.items} />
          </section>
          {d.complaints.length > 0 && (
            <section>
              <h3 className="mb-2 font-semibold">Complaints</h3>
              <ul className="space-y-2">
                {d.complaints.map((c) => (
                  <li key={c.id} className="rounded-xl bg-cream-100 px-3 py-2 ring-1 ring-cream-300/70">
                    <p className="text-sm font-semibold">
                      {complaintTypeLabel[c.type]} · by {c.raisedByRole === 'donor' ? 'donor' : 'NGO'} · {c.status.replace('_', ' ')}
                    </p>
                    <p className="text-base text-ink-700">{c.description}</p>
                    <Link to={`/admin/complaints?open=${c.id}`} className="text-sm font-semibold text-forest-700 underline">
                      Open complaint
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section>
            <h3 className="mb-2 font-semibold">Timeline</h3>
            <DonationTimeline history={d.history} viewer="admin" requestOrgNames={d.requests.map((r) => r.orgName)} slots={d.slots} />
            <p className="mt-2 text-sm text-ink-500">Last updated {formatDateTime(d.updatedAt)}.</p>
          </section>
        </div>
      )}
    </Drawer>
  );
}
