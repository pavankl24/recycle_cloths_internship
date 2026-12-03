import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DonationStatusBadge, donationStatusMeta } from '../../components/donations/shared';
import { DocIcon, SearchIcon } from '../../components/icons';
import { EmptyDonationsArt, NoResultsArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Button, Card, EmptyState, Input, Pagination, Select, SkeletonCard, useToast } from '../../components/ui';
import { qs, useFetch } from '../../hooks/useFetch';
import { useDebounced, useDocumentTitle } from '../../hooks/useMisc';
import { apiDownload, ApiError } from '../../lib/api';
import { fmtDateIst } from '../../lib/time';
import type { CategoryNode, DonationStatus, HistoryRow, Page } from '../../types';

const STATUSES: DonationStatus[] = ['DRAFT', 'REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED', 'DISTRIBUTED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'DISPUTED'];
const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'updated', label: 'Recently updated' },
  { value: 'pickup', label: 'Pickup date' },
];

/** Full donation history with filters and CSV export (donor or NGO). */
export function HistoryPage({ viewer }: { viewer: 'donor' | 'ngo' }) {
  useDocumentTitle('Donation history');
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const debounced = useDebounced(search.trim());
  const [exporting, setExporting] = useState(false);
  const base = viewer === 'donor' ? '/donations/history' : '/ngo/history';

  const set = (next: Record<string, string>) => {
    const merged = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) if (v) merged.set(k, v); else merged.delete(k);
    if (!('page' in next)) merged.delete('page');
    setParams(merged, { replace: true });
  };
  useEffect(() => {
    if (debounced !== (params.get('search') ?? '')) set({ search: debounced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const filters = {
    status: params.get('status') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    category: params.get('category') ?? '',
    search: params.get('search') ?? '',
    sort: params.get('sort') ?? 'newest',
  };
  const page = Math.max(1, Number(params.get('page')) || 1);
  const query = qs({ ...filters, page, pageSize: 15 });
  const { data, loading, error, reload } = useFetch<Page<HistoryRow>>(`${base}${query}`);
  const cats = useFetch<{ categories: CategoryNode[] }>('/categories');
  const catOptions = useMemo(
    () => (cats.data?.categories ?? []).flatMap((c) => [{ value: String(c.id), label: `${c.name} (all)` }, ...c.children.map((ch) => ({ value: String(ch.id), label: `${c.name} › ${ch.name}` }))]),
    [cats.data],
  );
  const hasFilters = !!(filters.status || filters.from || filters.to || filters.category || filters.search);
  const detailPath = (id: string, status: DonationStatus) =>
    viewer === 'donor' ? (status === 'DRAFT' ? `/donor/donate/${id}` : `/donor/donations/${id}`) : `/ngo/requests/${id}`;

  async function exportCsv() {
    setExporting(true);
    try {
      await apiDownload(`${base}/export.csv${qs(filters)}`, 'donation-history.csv');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not export.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Donation history"
        description={viewer === 'donor' ? 'Every donation you’ve made, from draft to distribution.' : 'Every donation request your organization has received.'}
        actions={
          <Button variant="secondary" icon={<DocIcon size={20} />} onClick={() => void exportCsv()} loading={exporting} disabled={!data?.total}>
            Export CSV
          </Button>
        }
      />

      <section aria-label="Filters" className="mb-6 grid gap-4 rounded-3xl bg-cream-50 p-4 shadow-soft ring-1 ring-cream-300/70 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
        <Input
          label="Search"
          type="search"
          placeholder={viewer === 'donor' ? 'Organization, item or city' : 'Donor, item or city'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leading={<SearchIcon size={20} />}
        />
        <Select
          label="Status"
          placeholder="Any status"
          value={filters.status}
          onChange={(e) => set({ status: e.target.value })}
          options={STATUSES.map((s) => ({ value: s, label: donationStatusMeta[s].label }))}
        />
        <Select label="Category" placeholder="Any items" value={filters.category} onChange={(e) => set({ category: e.target.value })} options={catOptions} />
        <Input label="From" type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} />
        <Input label="To" type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} />
        <Select label="Sort by" value={filters.sort} onChange={(e) => set({ sort: e.target.value })} options={SORTS} />
      </section>

      <div aria-live="polite" aria-busy={loading}>
        {error ? (
          <Alert title="We couldn’t load your history.">
            {error.message}{' '}
            <button type="button" className="font-semibold underline" onClick={() => void reload()}>
              Try again
            </button>
          </Alert>
        ) : loading && !data ? (
          <div className="grid gap-3">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </div>
        ) : data && data.items.length === 0 ? (
          <EmptyState
            illustration={hasFilters ? <NoResultsArt /> : <EmptyDonationsArt />}
            title={hasFilters ? 'Nothing matches these filters' : 'No donations yet'}
            description={hasFilters ? 'Try a wider date range or clear the filters.' : viewer === 'donor' ? 'Your donations will be listed here.' : 'Requests from donors will be listed here.'}
            action={
              hasFilters && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setParams({}, { replace: true });
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          />
        ) : data ? (
          <>
            <p className="mb-3 text-base text-ink-500">
              {data.total} {data.total === 1 ? 'donation' : 'donations'}
            </p>
            {/* Table on wide screens */}
            <div className="hidden overflow-x-auto rounded-2xl bg-cream-50 shadow-soft ring-1 ring-cream-300/70 lg:block">
              <table className="w-full text-left text-base">
                <thead className="border-b border-cream-300/70 text-sm uppercase tracking-wide text-ink-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Items</th>
                    <th scope="col" className="px-4 py-3 font-semibold">{viewer === 'donor' ? 'Organization' : 'Donor'}</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Created</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Pickup</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Distributed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-300/60">
                  {data.items.map((r) => (
                    <tr key={r.id} className="hover:bg-cream-100/70">
                      <td className="max-w-xs px-4 py-3">
                        <Link to={detailPath(r.id, r.status)} className="font-semibold text-forest-800 underline-offset-4 hover:underline">
                          {r.itemCount} items
                        </Link>
                        <p className="truncate text-sm text-ink-500" title={r.itemsSummary}>
                          {r.itemsSummary}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {r.counterpart ?? '—'}
                        {r.city && <p className="text-sm text-ink-500">{r.city}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <DonationStatusBadge status={r.status} />
                        {r.rating && <p className="mt-1 text-sm text-ink-500">{r.rating}★</p>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{fmtDateIst(r.createdAt)}</td>
                      <td className="whitespace-nowrap px-4 py-3">{r.scheduledStart ? fmtDateIst(r.scheduledStart) : '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {r.distributedAt ? fmtDateIst(r.distributedAt) : '—'}
                        {r.beneficiariesHelped !== null && <p className="text-sm text-ink-500">{r.beneficiariesHelped} helped</p>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Cards on phones and tablets */}
            <ul className="grid gap-3 lg:hidden">
              {data.items.map((r) => (
                <li key={r.id}>
                  <Card padding="sm" className="relative">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <DonationStatusBadge status={r.status} />
                      <span className="text-sm text-ink-500">{fmtDateIst(r.createdAt)}</span>
                    </div>
                    <Link to={detailPath(r.id, r.status)} className="mt-2 block font-semibold after:absolute after:inset-0 after:rounded-2xl">
                      {r.itemCount} items · {r.counterpart ?? 'No organization yet'}
                    </Link>
                    <p className="mt-1 text-base text-ink-700">{r.itemsSummary}</p>
                    {(r.scheduledStart || r.distributedAt) && (
                      <p className="mt-1 text-sm text-ink-500">
                        {r.scheduledStart && `Pickup ${fmtDateIst(r.scheduledStart)}`}
                        {r.distributedAt && ` · Distributed ${fmtDateIst(r.distributedAt)}`}
                        {r.beneficiariesHelped !== null && ` · ${r.beneficiariesHelped} helped`}
                      </p>
                    )}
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
    </>
  );
}
