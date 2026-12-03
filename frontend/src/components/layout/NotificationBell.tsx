import { Link, useNavigate } from 'react-router';
import { useNotifications } from '../../hooks/NotificationsContext';
import { timeAgo } from '../../hooks/useMisc';
import { BellIcon } from '../icons';
import { NotificationIcon } from '../NotificationIcon';
import { cx } from '../ui';
import { Popover } from './Popover';

export function NotificationBell() {
  const { latest, unreadCount, markRead, markAllRead } = useNotifications();
  const navigate = useNavigate();

  return (
    <Popover
      label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
      button={() => (
        <span className="relative">
          <BellIcon size={24} />
          {unreadCount > 0 && (
            <span className="absolute -right-2 -top-1.5 grid min-w-5 place-items-center rounded-full bg-terracotta-600 px-1 text-xs font-bold leading-5 text-white ring-2 ring-cream-100">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </span>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between border-b border-cream-300/70 px-4 py-3">
            <p className="font-display text-lg font-semibold">Notifications</p>
            {unreadCount > 0 && (
              <button type="button" onClick={() => void markAllRead()} className="min-h-10 rounded-lg px-2 text-sm font-semibold text-forest-700 hover:bg-forest-50">
                Mark all read
              </button>
            )}
          </div>
          {latest.length === 0 ? (
            <p className="px-4 py-8 text-center text-base text-ink-500">You’re all caught up. New updates will appear here.</p>
          ) : (
            <ul className="max-h-[60dvh] divide-y divide-cream-300/60 overflow-y-auto">
              {latest.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.read) void markRead(n.id);
                      close();
                      if (n.link) navigate(n.link);
                    }}
                    className={cx('flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-cream-100', !n.read && 'bg-forest-50/60')}
                  >
                    <span className="relative">
                      <NotificationIcon type={n.type} size="sm" />
                      {!n.read && <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-terracotta-500 ring-2 ring-cream-50" aria-hidden />}
                    </span>
                    <span className="min-w-0">
                      <span className={cx('block text-base leading-snug', n.read ? 'text-ink-700' : 'font-medium text-ink-900')}>{n.message}</span>
                      <span className="mt-0.5 block text-sm text-ink-500">
                        {timeAgo(n.createdAt)}
                        {!n.read && <span className="sr-only"> · unread</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link to="/notifications" onClick={close} className="block border-t border-cream-300/70 px-4 py-3 text-center text-base font-semibold text-forest-700 hover:bg-forest-50">
            See all notifications
          </Link>
        </div>
      )}
    </Popover>
  );
}
