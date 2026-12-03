import { Link, useSearchParams } from 'react-router';
import { RequestStatusBadge, itemCountLabel } from '../../components/donations/shared';
import { ChevronRightIcon, ClockIcon, PinIcon } from '../../components/icons';
import { EmptyQueueArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Card, EmptyState, Pagination, SkeletonCard, Tabs, tabPanelProps, useTabsId } from '../../components/ui';
import { qs, useFetch } from '../../hooks/useFetch';
import { formatDateTime, timeAgo, useDocumentTitle } from '../../hooks/useMisc';
import type { NgoRequestListItem, NgoRequestPage, RequestStatus } from '../../types';

const TABS: { id: RequestStatus; label: string }[] = [
  { id: 'pending', label: 'New' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'rejected', label: 'Declined' },
  { id: 'expired', label: 'Expired' },
  { id: 'cancelled', label: 'Cancelled' },
];

const EMPTY: Record<RequestStatus, { title: string; text: string }> = {
  pending: { title: 'No new requests', text: 'When a donor chooses your organization, their request appears here. You’ll also get a notification.' },
  accepted: { title: 'Nothing accepted yet', text: 'Requests you accept appear here, with the donor’s address and phone number.' },
  rejected: { title: 'No declined requests', text: 'Requests you decline appear here.' },
  expired: { title: 'No expired requests', text: 'Requests you don’t answer within 5 days expire and appear here.' },
  cancelled: { title: 'No cancellations', text: 'If a donor cancels a request they sent you, it appears here.' },
};

export function RequestsInbox() {
  useDocumentTitle('Donation requests');
  const tabsId = useTabsId();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get('status')) ? params.get('status') : 'pending') as RequestStatus;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const { data, loading, error, reload } = useFetch<NgoRequestPage>(`/ngo/requests${qs({ status: tab, page, pageSize: 10 })}`);

  return (
    <>
      <PageHeader title="Donation requests" description="Donors who chose your organization. Please answer new requests within 5 days." />
      <Tabs
        label="Requests by status"
        idBase={tabsId}
        value={tab}
        onChange={(id) => setParams(id === 'pending' ? {} : { status: id }, { replace: true })}
        items={TABS.map((t) => ({ ...t, count: data?.counts[t.id] }))}
      />
      <div {...tabPanelProps(tabsId, tab)} className="mt-6 outline-none" aria-busy={loading}>
        {error ? (
          <Alert title="We couldn’t load requests.">
            {error.code === 'NO_ORGANIZATION' ? (
              <>
                {error.message} <Link to="/ngo/onboarding" className="font-semibold underline">Set up your profile</Link>
              </>
            ) : (
              <>
                {error.message}{' '}
                <button type="button" className="font-semibold underline" onClick={() => void reload()}>
                  Try again
                </button>
              </>
            )}
          </Alert>
        ) : loading && !data ? (
          <div className="grid gap-4">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </div>
        ) : data && data.items.length === 0 ? (
          <EmptyState illustration={<EmptyQueueArt />} title={EMPTY[tab].title} description={EMPTY[tab].text} />
        ) : data ? (
          <>
            <ul className={loading ? 'grid gap-4 opacity-60' : 'grid gap-4'}>
              {data.items.map((r) => (
                <li key={r.donationId}>
                  <RequestCard r={r} />
                </li>
              ))}
            </ul>
            <div className="mt-8">
              <Pagination page={data.page} totalPages={data.totalPages} onChange={(p) => setParams({ ...(tab === 'pending' ? {} : { status: tab }), page: String(p) })} />
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}

export function RequestCard({ r }: { r: NgoRequestListItem }) {
  const hoursLeft = r.expiresAt ? (new Date(r.expiresAt).getTime() - Date.now()) / 3_600_000 : null;
  return (
    <Card interactive padding="none" className="group relative">
      <div className="flex items-center gap-4 p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <RequestStatusBadge status={r.requestStatus} />
            <span className="text-sm text-ink-500">Received {timeAgo(r.requestedAt)}</span>
          </div>
          <h3 className="mt-2 text-lg font-semibold">
            <Link to={`/ngo/requests/${r.donationId}`} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none group-has-[:focus-visible]:underline">
              {r.donorFirstName} · {itemCountLabel(r.itemCount)}
            </Link>
          </h3>
          <p className="mt-1 text-base text-ink-700">{r.categories.join(', ')}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-ink-500">
            {r.area && (
              <span className="inline-flex items-center gap-1">
                <PinIcon size={16} /> {r.area.city} {r.area.pincode}
              </span>
            )}
            {r.expiresAt && (
              <span className={`inline-flex items-center gap-1 ${hoursLeft !== null && hoursLeft < 24 ? 'font-semibold text-terracotta-700' : ''}`}>
                <ClockIcon size={16} /> Reply by {formatDateTime(r.expiresAt)}
              </span>
            )}
          </p>
        </div>
        <ChevronRightIcon className="shrink-0 text-ink-500 transition-transform group-hover:translate-x-1" />
      </div>
    </Card>
  );
}
