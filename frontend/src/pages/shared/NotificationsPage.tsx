import { useState } from 'react';
import { useNavigate } from 'react-router';
import { EmptyQueueArt } from '../../components/illustrations';
import { NotificationIcon, notificationLabel } from '../../components/NotificationIcon';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Button, Card, EmptyState, Pagination, Skeleton, Tabs, tabPanelProps, useTabsId, cx, useToast } from '../../components/ui';
import { useNotifications } from '../../hooks/NotificationsContext';
import { qs, useFetch } from '../../hooks/useFetch';
import { formatDateTime, timeAgo, useDocumentTitle } from '../../hooks/useMisc';
import { api } from '../../lib/api';
import type { AppNotification, Page } from '../../types';

/** "Today", "Yesterday" or "Mon 2 Dec" in India time, keeping the server's newest-first order. */
function groupByDay(items: AppNotification[]): [string, AppNotification[]][] {
  const key = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const today = key(new Date().toISOString());
  const yesterday = key(new Date(Date.now() - 86_400_000).toISOString());
  const groups = new Map<string, AppNotification[]>();
  for (const n of items) {
    const k = key(n.createdAt);
    const label = k === today ? 'Today' : k === yesterday ? 'Yesterday' : new Date(n.createdAt).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
    groups.set(label, [...(groups.get(label) ?? []), n]);
  }
  return [...groups.entries()];
}

export function NotificationsPage() {
  useDocumentTitle('Notifications');
  const toast = useToast();
  const navigate = useNavigate();
  const tabsId = useTabsId();
  const bell = useNotifications();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const { data, loading, error, setData, reload } = useFetch<Page<AppNotification> & { unreadCount: number }>(
    `/notifications${qs({ page, pageSize: 10, unread: filter === 'unread' ? 'true' : undefined })}`,
  );

  async function markRead(n: AppNotification) {
    if (n.read) return;
    setData((d) => (d ? { ...d, unreadCount: Math.max(0, d.unreadCount - 1), items: d.items.map((x) => (x.id === n.id ? { ...x, read: true } : x)) } : d));
    try {
      await api(`/notifications/${n.id}/read`, { method: 'PATCH' });
      void bell.refresh();
    } catch {
      toast.error('Could not mark as read.');
      void reload();
    }
  }

  async function markAll() {
    await bell.markAllRead();
    toast.success('All notifications marked as read.');
    void reload();
  }

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Updates about your account, verification and donations."
        actions={
          (data?.unreadCount ?? 0) > 0 && (
            <Button variant="secondary" onClick={() => void markAll()}>
              Mark all as read
            </Button>
          )
        }
      />
      <div className="mb-5 max-w-sm">
        <Tabs
          idBase={tabsId}
          label="Filter notifications"
          value={filter}
          onChange={(f) => {
            setFilter(f);
            setPage(1);
          }}
          items={[
            { id: 'all', label: 'All' },
            { id: 'unread', label: 'Unread', count: data?.unreadCount },
          ]}
        />
      </div>

      <div {...tabPanelProps(tabsId, filter)}>
        {error ? (
          <Alert>{error.message}</Alert>
        ) : loading && !data ? (
          <div className="space-y-3" role="status" aria-label="Loading notifications">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-2xl" />
            ))}
          </div>
        ) : !data?.items.length ? (
          <EmptyState
            illustration={<EmptyQueueArt />}
            title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            description="We’ll let you know here when something needs your attention."
          />
        ) : (
          <>
            {groupByDay(data.items).map(([day, items]) => (
            <section key={day} className="mb-5" aria-label={day}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-500">{day}</h2>
            <Card padding="none">
              <ul className="divide-y divide-cream-300/60">
                {items.map((n) => (
                  <li key={n.id} className={cx('flex gap-4 px-4 py-4 sm:px-5', !n.read && 'bg-forest-50/50')}>
                    <NotificationIcon type={n.type} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink-500">{notificationLabel(n.type)}</p>
                      <p className={cx('text-base leading-snug', !n.read && 'font-medium')}>{n.message}</p>
                      <p className="mt-1 text-sm text-ink-500" title={formatDateTime(n.createdAt)}>
                        {timeAgo(n.createdAt)}
                        {!n.read && ' · Unread'}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {n.link && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              void markRead(n);
                              navigate(n.link!);
                            }}
                          >
                            Open
                          </Button>
                        )}
                        {!n.read && (
                          <Button size="sm" variant="ghost" onClick={() => void markRead(n)}>
                            Mark as read
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
            </section>
            ))}
            <div className="mt-6">
              <Pagination page={data.page} totalPages={data.totalPages} onChange={setPage} />
            </div>
          </>
        )}
      </div>
    </>
  );
}
