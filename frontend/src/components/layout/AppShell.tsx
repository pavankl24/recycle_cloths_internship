import { useRef, type ComponentType } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { NotificationsProvider } from '../../hooks/NotificationsContext';
import { gsap, motionAllowed, useEnter, useGSAP } from '../../lib/motion';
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
  /** Top bar only; the phone tab bar has room for four items (the rest live in the user menu). */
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
 * Signed-in layout: one top bar (logo, main navigation on desktop ≥1024px,
 * notification bell and user menu) and a bottom tab bar on phones/tablets.
 * There is no sidebar, so pages use the full width.
 */
export function AppShell() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  // When the route changes, the page's sections rise into place one after another.
  const pageRef = useEnter<HTMLDivElement>({ y: 28, duration: 0.6, stagger: 0.07, ease: 'expo.out', children: true }, [pathname]);
  if (!user) return null;
  const items = NAV[user.role];

  return (
    <NotificationsProvider>
      <a href="#main" className="sr-only z-50 rounded-xl bg-mist-50 p-3 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="sticky top-0 z-40 print:hidden border-b border-mist-300/60 bg-mist-50/80 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-page items-center gap-4 px-4 sm:px-6 lg:px-10">
            <Link to={homePath[user.role]} className="shrink-0 rounded-xl">
              <Logo compact />
            </Link>
            <TopNav items={items} />
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <NotificationBell />
              <UserMenu />
            </div>
          </div>
        </header>

        <main id="main" className="mx-auto w-full max-w-page flex-1 px-4 pb-32 pt-6 sm:px-6 sm:pt-8 lg:px-10 lg:pb-12 print:max-w-none print:p-0">
          <div ref={pageRef} key={pathname}>
            <Outlet />
          </div>
        </main>
      </div>

      {/* Bottom tab bar (phones & tablets) */}
      <nav
        aria-label="Main"
        className="print:hidden fixed inset-x-0 bottom-0 z-40 border-t border-mist-300/80 bg-mist-50/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgb(28_38_33/0.15)] backdrop-blur-md lg:hidden"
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
                    isActive ? 'text-brand-700' : 'text-ink-500 hover:text-ink-900',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cx('grid h-8 w-14 place-items-center rounded-full transition-colors', isActive && 'bg-brand-100')}>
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

/**
 * Desktop navigation in the top bar. A blue pill sits behind the active link
 * and glides to the new one when the page changes.
 */
function TopNav({ items }: { items: NavItem[] }) {
  const listRef = useRef<HTMLUListElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const { pathname } = useLocation();

  useGSAP(
    () => {
      const list = listRef.current;
      const pill = pillRef.current;
      if (!list || !pill) return;
      const place = (animate: boolean) => {
        const active = list.querySelector<HTMLElement>('a[aria-current="page"]');
        if (!active) {
          gsap.to(pill, { autoAlpha: 0, duration: 0.2 });
          return;
        }
        const to = { x: active.offsetLeft, width: active.offsetWidth, autoAlpha: 1 };
        if (animate && motionAllowed()) gsap.to(pill, { ...to, duration: 0.5, ease: 'power3.inOut' });
        else gsap.set(pill, to);
      };
      place(pill.dataset.placed === '1');
      pill.dataset.placed = '1';
      // Widths change when the web font finishes loading or the window is resized.
      const snap = () => place(false);
      void document.fonts?.ready.then(snap);
      window.addEventListener('resize', snap);
      return () => window.removeEventListener('resize', snap);
    },
    { dependencies: [pathname], revertOnUpdate: false },
  );

  return (
    <nav aria-label="Main" className="hidden min-w-0 flex-1 justify-center lg:flex">
      <ul ref={listRef} className="relative flex items-center gap-1 rounded-full bg-mist-200/70 p-1 ring-1 ring-mist-300/70">
        <span ref={pillRef} aria-hidden className="invisible absolute inset-y-1 left-0 rounded-full bg-brand-700 shadow-glow" />
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cx(
                  'relative z-10 flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors duration-300',
                  isActive ? 'text-white' : 'text-ink-700 hover:bg-mist-50 hover:text-ink-900',
                )
              }
            >
              <span className="hidden xl:inline-flex">
                <item.icon size={18} />
              </span>
              {item.short ?? item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
