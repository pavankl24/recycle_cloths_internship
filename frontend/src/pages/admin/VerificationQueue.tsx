import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ChevronRightIcon, SearchIcon } from '../../components/icons';
import { EmptyQueueArt, NoResultsArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Badge, Button, EmptyState, Input, Pagination, Select, Skeleton, Tabs, tabPanelProps, useTabsId } from '../../components/ui';
import { qs, useFetch } from '../../hooks/useFetch';
import { timeAgo, useDebounced, useDocumentTitle } from '../../hooks/useMisc';
import { orgTypeLabel, type AdminOrgListItem, type OrgStatus, type Page } from '../../types';
import { OrgReviewDrawer } from './OrgReviewDrawer';

type QueueResponse = Page<AdminOrgListItem> & { counts: Record<OrgStatus, number> };
const STATUSES: OrgStatus[] = ['pending', 'verified', 'rejected'];
const TAB_LABEL: Record<OrgStatus, string> = { pending: 'Pending', verified: 'Verified', rejected: 'Rejected' };

export function VerificationQueue() {
  useDocumentTitle('Verification queue');
  const tabsId = useTabsId();
  const [params, setParams] = useSearchParams();
  const status = (STATUSES.includes(params.get('status') as OrgStatus) ? params.get('status') : 'pending') as OrgStatus;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const type = params.get('type') ?? '';
  const openId = params.get('open');

  const [search, setSearch] = useState(params.get('search') ?? '');
  const [city, setCity] = useState(params.get('city') ?? '');
  const dSearch = useDebounced(search.trim());
  const dCity = useDebounced(city.trim());

  function update(next: Record<string, string | null>, resetPage = true) {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k);
    if (resetPage) p.delete('page');
    setParams(p, { replace: true });
  }

  useEffect(() => {
    if (dSearch !== (params.get('search') ?? '') || dCity !== (params.get('city') ?? '')) update({ search: dSearch, city: dCity });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dSearch, dCity]);

  const { data, loading, error, reload } = useFetch<QueueResponse>(
    `/admin/organizations${qs({ status, search: params.get('search'), city: params.get('city'), type, page, pageSize: 10 })}`,
  );

  const counts = data?.counts;
  const hasFilters = !!(params.get('search') || params.get('city') || type);

  return (
    <>
      <PageHeader title="Verification queue" description="Oldest submissions first. Open one to see every detail and its history." />

      <div className="space-y-4">
        <Tabs
          idBase={tabsId}
          label="Verification status"
          value={status}
          onChange={(s) => update({ status: s })}
          items={STATUSES.map((s) => ({ id: s, label: TAB_LABEL[s], count: counts?.[s] }))}
        />
        <div className="grid gap-3 rounded-2xl bg-cream-50 p-4 shadow-soft ring-1 ring-cream-300/70 sm:grid-cols-3">
          <Input label="Search" type="search" placeholder="Name, Darpan ID, email…" value={search} onChange={(e) => setSearch(e.target.value)} leading={<SearchIcon size={20} />} />
          <Input label="City" placeholder="Any city" value={city} onChange={(e) => setCity(e.target.value)} />
          <Select label="Type" placeholder="All types" value={type} onChange={(e) => update({ type: e.target.value })} options={Object.entries(orgTypeLabel).map(([value, label]) => ({ value, label }))} />
        </div>
      </div>

      <div className="mt-6" {...tabPanelProps(tabsId, status)} aria-busy={loading}>
        {error ? (
          <Alert title="We couldn’t load the queue.">
            {error.message}{' '}
            <button type="button" className="font-semibold underline" onClick={() => void reload()}>
              Try again
            </button>
          </Alert>
        ) : loading && !data ? (
          <div className="space-y-3" role="status" aria-label="Loading queue">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-2xl" />
            ))}
          </div>
        ) : data && data.items.length === 0 ? (
          hasFilters ? (
            <EmptyState illustration={<NoResultsArt />} title="No matches" description="Try a different search or city." action={<Button variant="secondary" onClick={() => { setSearch(''); setCity(''); update({ search: null, city: null, type: null }); }}>Clear filters</Button>} />
          ) : status === 'pending' ? (
            <EmptyState illustration={<EmptyQueueArt />} title="All caught up!" description="There are no organizations waiting for review. New submissions will appear here and in your notifications." />
          ) : (
            <EmptyState illustration={<NoResultsArt />} title={`No ${TAB_LABEL[status].toLowerCase()} organizations`} />
          )
        ) : data ? (
          <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            {/* Table on tablet & desktop */}
            <div className="hidden overflow-x-auto rounded-2xl bg-cream-50 shadow-soft ring-1 ring-cream-300/70 md:block">
              <table className="w-full text-left text-base">
                <thead className="bg-cream-200/70 text-sm uppercase tracking-wide text-ink-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Organization</th>
                    <th scope="col" className="px-4 py-3 font-semibold">City</th>
                    <th scope="col" className="px-4 py-3 font-semibold">{status === 'pending' ? 'Submitted' : 'Updated'}</th>
                    <th scope="col" className="hidden px-4 py-3 font-semibold lg:table-cell">Contact</th>
                    <th scope="col" className="hidden px-4 py-3 font-semibold xl:table-cell">Activity</th>
                    <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-300/60">
                  {data.items.map((o) => (
                    <tr key={o.id} className="transition-colors hover:bg-cream-100">
                      <td className="px-4 py-3">
                        <p className="font-semibold">{o.name}</p>
                        <p className="text-sm text-ink-500">
                          {orgTypeLabel[o.type]}
                          {o.registrationNo && <span className="font-mono"> · {o.registrationNo}</span>}
                        </p>
                      </td>
                      <td className="px-4 py-3">{o.city}</td>
                      <td className="px-4 py-3 text-ink-700">{o.submittedAt ? timeAgo(status === 'pending' ? o.submittedAt : (o.verifiedAt ?? o.submittedAt)) : '—'}</td>
                      <td className="hidden px-4 py-3 lg:table-cell">
                        <p>{o.contactPerson ?? '—'}</p>
                        <p className="max-w-56 truncate text-sm text-ink-500">{o.accountEmail}</p>
                      </td>
                      <td className="hidden px-4 py-3 text-sm text-ink-700 xl:table-cell">
                        {o.activity ? (
                          <>
                            {o.activity.requests} requests · {o.activity.distributed} distributed
                            {o.activity.avgRating !== null && ` · ${o.activity.avgRating}★`}
                            {o.activity.flagged > 0 && <span className="block font-semibold text-saffron-700">{o.activity.flagged} flagged</span>}
                            {o.suspended && <span className="block font-semibold text-danger-700">Suspended</span>}
                          </>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant={status === 'pending' ? 'primary' : 'secondary'} onClick={() => update({ open: o.id }, false)} aria-label={`Review ${o.name}`}>
                          {status === 'pending' ? 'Review' : 'Open'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Cards on phones */}
            <ul className="space-y-3 md:hidden">
              {data.items.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => update({ open: o.id }, false)}
                    className="flex w-full items-center gap-3 rounded-2xl bg-cream-50 p-4 text-left shadow-soft ring-1 ring-cream-300/70 transition-shadow hover:shadow-lift"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{o.name}</p>
                      <p className="text-sm text-ink-500">
                        {orgTypeLabel[o.type]} · {o.city}
                      </p>
                      {o.submittedAt && <p className="mt-1 text-sm text-ink-500">Submitted {timeAgo(o.submittedAt)}</p>}
                    </div>
                    {status === 'pending' && <Badge tone="warning">Review</Badge>}
                    <ChevronRightIcon className="shrink-0 text-ink-500" />
                  </button>
                </li>
              ))}
            </ul>

            <div className="mt-6">
              <Pagination page={data.page} totalPages={data.totalPages} onChange={(p) => update({ page: String(p) }, false)} />
            </div>
          </div>
        ) : null}
      </div>

      <OrgReviewDrawer orgId={openId} onClose={() => update({ open: null }, false)} onChanged={() => void reload()} />
    </>
  );
}
