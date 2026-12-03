import type { ComponentType } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { NotificationsProvider } from '../../hooks/NotificationsContext';
import { homePath, type Role } from '../../types';
import {
  BoxIcon,
  BuildingIcon,
  ClipboardIcon,
  ClockIcon,
  GiftIcon,
  HomeIcon,
  InboxIcon,
  PinIcon,
  SearchIcon,
  ShieldIcon,
  UserIcon,
} from '../icons';
import { Logo } from '../Logo';
import { cx } from '../ui';
import { NotificationBell } from './NotificationBell';
import { UserMenu } from './UserMenu';

interface NavItem {
  to: string;
  label: string;
  short?: string;
  icon: ComponentType<{ size?: number }>;
  end?: boolean;
  /** Sidebar only; the phone tab bar has room for four items (the rest live in the user menu). */
  desktopOnly?: boolean;
}

const NAV: Record<Role, NavItem[]> = {
  donor: [
    { to: '/donor', label: 'Home', icon: HomeIcon, end: true },
    { to: '/donor/donate', label: 'Donate items', short: 'Donate', icon: GiftIcon },
    { to: '/donor/donations', label: 'My donations', short: 'Donations', icon: BoxIcon },
    { to: '/donor/addresses', label: 'My addresses', short: 'Addresses', icon: PinIcon, desktopOnly: true },
    { to: '/donor/history', label: 'History', icon: ClipboardIcon, desktopOnly: true },
    { to: '/organizations', label: 'Find NGOs', icon: SearchIcon, desktopOnly: true },
    { to: '/donor/profile', label: 'Profile', icon: UserIcon },
  ],
  ngo: [
    { to: '/ngo', label: 'Home', icon: HomeIcon, end: true },
    { to: '/ngo/requests', label: 'Donation requests', short: 'Requests', icon: InboxIcon },
    { to: '/ngo/pickups', label: 'Pickups', icon: ClockIcon },
    { to: '/ngo/history', label: 'History', icon: ClipboardIcon, desktopOnly: true },
    { to: '/ngo/onboarding', label: 'Organization profile', short: 'Profile', icon: BuildingIcon, desktopOnly: true },
    { to: '/ngo/status', label: 'Verification', icon: ShieldIcon, desktopOnly: true },
    { to: '/account', label: 'Account', icon: UserIcon },
  ],
  admin: [
    { to: '/admin', label: 'Dashboard', icon: HomeIcon, end: true },
    { to: '/admin/donations', label: 'Donations', icon: BoxIcon },
    { to: '/admin/complaints', label: 'Complaints', icon: ShieldIcon },
    { to: '/admin/verifications', label: 'Organizations', short: 'NGOs', icon: BuildingIcon },
    { to: '/admin/categories', label: 'Categories', icon: ClipboardIcon, desktopOnly: true },
    { to: '/organizations', label: 'Public directory', short: 'Directory', icon: SearchIcon, desktopOnly: true },
    { to: '/account', label: 'Account', icon: UserIcon, desktopOnly: true },
  ],
};

/**
 * Signed-in layout: sidebar on desktop (≥1024px), top bar with the
 * notification bell and user menu, and a bottom tab bar on phones/tablets.
 */
export function AppShell() {
  const { user } = useAuth();
  if (!user) return null;
  const items = NAV[user.role];

  return (
    <NotificationsProvider>
      <a href="#main" className="sr-only z-50 rounded-xl bg-cream-50 p-3 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr] print:block">
        {/* Sidebar (desktop) */}
        <aside className="sticky top-0 hidden h-dvh print:hidden flex-col border-r border-cream-300/70 bg-cream-50/80 px-4 py-6 lg:flex">
          <Link to={homePath[user.role]} className="mb-8 rounded-xl px-2">
            <Logo />
          </Link>
          <nav aria-label="Main" className="flex-1">
            <ul className="space-y-1">
              {items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cx(
                        'flex min-h-12 items-center gap-3 rounded-xl px-3 text-base font-medium transition-colors duration-150',
                        isActive ? 'bg-forest-700 text-white shadow-soft' : 'text-ink-700 hover:bg-cream-200 hover:text-ink-900',
                      )
                    }
                  >
                    <item.icon />
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="rounded-2xl bg-forest-50 p-4 text-sm text-forest-800 ring-1 ring-forest-100">
            <p className="font-semibold">Need help?</p>
            <p className="mt-1 text-ink-700">Every organization here is checked by our team before donors can choose it.</p>
          </div>
        </aside>

        <div className="flex min-h-dvh min-w-0 flex-col">
          {/* Top bar */}
          <header className="sticky top-0 z-40 print:hidden border-b border-cream-300/60 bg-cream-100/85 backdrop-blur-md">
            <div className="mx-auto flex h-16 max-w-page items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
              <Link to={homePath[user.role]} className="rounded-xl lg:hidden">
                <Logo compact />
              </Link>
              <p className="hidden text-base text-ink-500 lg:block">
                Signed in as <span className="font-semibold text-ink-900">{user.name}</span>
              </p>
              <div className="flex items-center gap-1">
                <NotificationBell />
                <UserMenu />
              </div>
            </div>
          </header>

          <main id="main" className="mx-auto w-full max-w-page flex-1 px-4 pb-32 pt-6 sm:px-6 lg:px-10 sm:pt-8 lg:px-10 lg:pb-12 print:max-w-none print:p-0">
            <Outlet />
          </main>
        </div>
      </div>

      {/* Bottom tab bar (phones & tablets) */}
      <nav
        aria-label="Main"
        className="print:hidden fixed inset-x-0 bottom-0 z-40 border-t border-cream-300/80 bg-cream-50/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgb(28_38_33/0.15)] backdrop-blur-md lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-4">
          {items.filter((item) => !item.desktopOnly).map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cx(
                    'flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-xs font-semibold transition-colors',
                    isActive ? 'text-forest-700' : 'text-ink-500 hover:text-ink-900',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cx('grid h-8 w-14 place-items-center rounded-full transition-colors', isActive && 'bg-forest-100')}>
                      <item.icon size={22} />
                    </span>
                    {item.short ?? item.label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </NotificationsProvider>
  );
}
