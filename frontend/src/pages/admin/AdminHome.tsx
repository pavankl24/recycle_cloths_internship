import type { ComponentType } from 'react';
import { Link } from 'react-router';
import { ChevronRightIcon, ClockIcon, EditIcon, HeartIcon, ShieldIcon, UserIcon } from '../../components/icons';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Badge, ButtonLink, Card, Skeleton, cx } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { timeAgo, useDocumentTitle } from '../../hooks/useMisc';
import { orgTypeLabel, type AdminOrgListItem, type Page } from '../../types';

interface AdminStats {
  organizations: { pending: number; verified: number; rejected: number; suspended: number };
  donors: number;
  ngoAccounts: number;
  ngoAccountsWithoutProfile: number;
}

export function AdminHome() {
  useDocumentTitle('Admin overview');
  const stats = useFetch<AdminStats>('/admin/stats');
  const queue = useFetch<Page<AdminOrgListItem>>('/admin/organizations?status=pending&pageSize=5');
  const s = stats.data;

  const cards: { label: string; value: number | undefined; icon: ComponentType<{ size?: number }>; tone: string; to?: string }[] = [
    { label: 'Waiting for review', value: s?.organizations.pending, icon: ClockIcon, tone: 'bg-saffron-100 text-saffron-700', to: '/admin/verifications?status=pending' },
    { label: 'Verified organizations', value: s?.organizations.verified, icon: ShieldIcon, tone: 'bg-forest-100 text-forest-800', to: '/admin/verifications?status=verified' },
    { label: 'Need changes', value: s?.organizations.rejected, icon: EditIcon, tone: 'bg-danger-50 text-danger-700', to: '/admin/verifications?status=rejected' },
    { label: 'Donors', value: s?.donors, icon: HeartIcon, tone: 'bg-terracotta-100 text-terracotta-700' },
  ];

  return (
    <>
      <PageHeader title="Overview" description="Keep the community safe: review new organizations promptly and fairly." actions={<ButtonLink to="/admin/verifications">Open verification queue</ButtonLink>} />

      {stats.error && <Alert className="mb-6">{stats.error.message}</Alert>}
      <section aria-label="Statistics" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c) => {
          const body = (
            <Card interactive={!!c.to} className="h-full">
              <span className={cx('grid size-11 place-items-center rounded-2xl', c.tone)}>
                <c.icon />
              </span>
              <p className="mt-4 font-display text-4xl font-semibold tabular-nums">
                {c.value === undefined ? <Skeleton className="h-10 w-14" /> : c.value.toLocaleString('en-IN')}
              </p>
              <p className="mt-1 text-base text-ink-700">{c.label}</p>
            </Card>
          );
          return c.to ? (
            <Link key={c.label} to={c.to} className="rounded-2xl">
              {body}
            </Link>
          ) : (
            <div key={c.label}>{body}</div>
          );
        })}
      </section>

      {s && s.ngoAccountsWithoutProfile > 0 && (
        <p className="mt-4 flex items-center gap-2 text-base text-ink-500">
          <UserIcon size={18} /> {s.ngoAccountsWithoutProfile} organization account{s.ngoAccountsWithoutProfile === 1 ? '' : 's'} signed up but haven’t submitted a profile yet.
        </p>
      )}

      <Card className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">Oldest in the queue</h2>
          <Link to="/admin/verifications" className="text-base font-semibold text-forest-700 hover:underline">
            See all
          </Link>
        </div>
        {queue.loading ? (
          <div className="space-y-3" role="status" aria-label="Loading queue">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : !queue.data?.items.length ? (
          <p className="py-6 text-center text-base text-ink-500">Nothing waiting. Nice work! ✨</p>
        ) : (
          <ul className="divide-y divide-cream-300/70">
            {queue.data.items.map((o) => (
              <li key={o.id}>
                <Link to={`/admin/verifications?open=${o.id}`} className="flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 hover:bg-cream-100">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{o.name}</p>
                    <p className="text-sm text-ink-500">
                      {orgTypeLabel[o.type]} · {o.city}
                      {o.submittedAt && ` · submitted ${timeAgo(o.submittedAt)}`}
                    </p>
                  </div>
                  <Badge tone="warning">Review</Badge>
                  <ChevronRightIcon className="text-ink-500" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
