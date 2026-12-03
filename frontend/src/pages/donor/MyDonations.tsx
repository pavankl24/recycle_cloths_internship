import { Link, useSearchParams } from 'react-router';
import { DonationStatusBadge, itemCountLabel } from '../../components/donations/shared';
import { ChevronRightIcon, GiftIcon, PinIcon } from '../../components/icons';
import { EmptyDonationsArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, ButtonLink, Card, EmptyState, Pagination, SkeletonCard, Tabs, tabPanelProps, useTabsId } from '../../components/ui';
import { qs, useFetch } from '../../hooks/useFetch';
import { formatDate, timeAgo, useDocumentTitle } from '../../hooks/useMisc';
import type { DonationListItem, DonationPage, DonationStatus } from '../../types';

type TabId = 'all' | DonationStatus;
const TABS: { id: TabId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'DRAFT', label: 'Drafts' },
  { id: 'REQUESTED', label: 'Waiting' },
  { id: 'ACCEPTED', label: 'Accepted' },
  { id: 'SCHEDULED', label: 'Scheduled' },
  { id: 'COLLECTED', label: 'Collected' },
  { id: 'DISTRIBUTED', label: 'Distributed' },
  { id: 'REJECTED', label: 'Declined' },
  { id: 'EXPIRED', label: 'No response' },
  { id: 'CANCELLED', label: 'Cancelled' },
];

const EMPTY_COPY: Record<TabId, string> = {
  SCHEDULED: 'Donations with an agreed pickup time appear here.',
  COLLECTED: 'Donations an organization has picked up appear here.',
  DISTRIBUTED: 'Donations that have reached people in need appear here.',
  DISPUTED: 'Donations with a reported problem appear here.',
  all: 'List the clothes and household items you’d like to give, and choose a verified organization to collect them.',
  DRAFT: 'Donations you start but don’t send yet are kept here.',
  REQUESTED: 'Requests waiting for an organization’s answer appear here.',
  ACCEPTED: 'Donations an organization has agreed to collect appear here.',
  REJECTED: 'Nothing declined. 🎉',
  EXPIRED: 'No requests have expired.',
  CANCELLED: 'You haven’t cancelled any donations.',
};

export function MyDonations() {
  useDocumentTitle('My donations');
  const tabsId = useTabsId();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get('status')) ? params.get('status') : 'all') as TabId;
  const page = Math.max(1, Number(params.get('page')) || 1);

  const { data, loading, error, reload } = useFetch<DonationPage>(
    `/donations${qs({ status: tab === 'all' ? undefined : tab, page, pageSize: 10 })}`,
  );
  const counts = data?.counts ?? {};
  const allCount = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);

  return (
    <>
      <PageHeader
        title="My donations"
        description="Track every donation from draft to pickup."
        actions={
          <ButtonLink to="/donor/donate" icon={<GiftIcon size={20} />}>
            Donate items
          </ButtonLink>
        }
      />
      <Tabs
        label="Filter by status"
        idBase={tabsId}
        value={tab}
        onChange={(id) => setParams(id === 'all' ? {} : { status: id }, { replace: true })}
        items={TABS.map((t) => ({ ...t, count: data ? (t.id === 'all' ? allCount : counts[t.id] ?? 0) : undefined }))}
      />
      <div {...tabPanelProps(tabsId, tab)} className="mt-6 outline-none" aria-busy={loading}>
        {error ? (
          <Alert title="We couldn’t load your donations.">
            {error.message}{' '}
            <button type="button" className="font-semibold underline" onClick={() => void reload()}>
              Try again
            </button>
          </Alert>
        ) : loading && !data ? (
          <div className="grid gap-4">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </div>
        ) : data && data.items.length === 0 ? (
          <EmptyState
            illustration={<EmptyDonationsArt />}
            title={tab === 'all' ? 'No donations yet' : 'Nothing here'}
            description={EMPTY_COPY[tab]}
            action={tab === 'all' || tab === 'DRAFT' ? <ButtonLink to="/donor/donate">Donate items</ButtonLink> : undefined}
          />
        ) : data ? (
          <>
            <ul className={loading ? 'grid gap-4 opacity-60 transition-opacity' : 'grid gap-4 transition-opacity'}>
              {data.items.map((d) => (
                <li key={d.id}>
                  <DonationCard d={d} />
                </li>
              ))}
            </ul>
            <div className="mt-8">
              <Pagination page={data.page} totalPages={data.totalPages} onChange={(p) => setParams({ ...(tab === 'all' ? {} : { status: tab }), page: String(p) })} />
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}

export function DonationCard({ d }: { d: DonationListItem }) {
  const href = d.status === 'DRAFT' ? `/donor/donate/${d.id}` : `/donor/donations/${d.id}`;
  return (
    <Card interactive padding="none" className="group relative">
      <div className="flex items-center gap-4 p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <DonationStatusBadge status={d.status} />
            <span className="text-sm text-ink-500">Updated {timeAgo(d.updatedAt)}</span>
          </div>
          <h3 className="mt-2 text-lg font-semibold">
            <Link to={href} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none group-has-[:focus-visible]:underline">
              {itemCountLabel(d.itemCount)}
              {d.categories.length > 0 && <span className="font-normal text-ink-700"> · {d.categories.slice(0, 3).join(', ')}{d.categories.length > 3 ? '…' : ''}</span>}
            </Link>
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-ink-500">
            {d.pickupCity && (
              <span className="inline-flex items-center gap-1">
                <PinIcon size={16} /> {d.pickupCity}
              </span>
            )}
            {d.organization && <span>{d.status === 'REJECTED' || d.status === 'EXPIRED' ? 'Last sent to' : 'To'} {d.organization.name}</span>}
            {d.status === 'REQUESTED' && d.expiresAt && <span>Answer due by {formatDate(d.expiresAt)}</span>}
            {d.status === 'DRAFT' && <span className="font-semibold text-forest-700">Continue where you left off</span>}
            {(d.status === 'REJECTED' || d.status === 'EXPIRED') && <span className="font-semibold text-terracotta-700">Choose another organization</span>}
          </p>
        </div>
        <ChevronRightIcon className="shrink-0 text-ink-500 transition-transform group-hover:translate-x-1" />
      </div>
    </Card>
  );
}
