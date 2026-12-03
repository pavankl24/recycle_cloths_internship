import { Link } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { BuildingIcon, ClipboardIcon, LogoutIcon, PinIcon, SearchIcon, ShieldIcon, UserIcon } from '../icons';
import { Popover } from './Popover';

const roleLabel = { donor: 'Donor', ngo: 'Organization', admin: 'Admin' } as const;

const EXTRA_LINKS = {
  donor: [
    { to: '/donor/addresses', label: 'My addresses', icon: PinIcon },
    { to: '/donor/history', label: 'Donation history', icon: ClipboardIcon },
    { to: '/organizations', label: 'Find NGOs', icon: SearchIcon },
    { to: '/complaints', label: 'My reports', icon: ShieldIcon },
  ],
  ngo: [
    { to: '/ngo/history', label: 'Donation history', icon: ClipboardIcon },
    { to: '/ngo/onboarding', label: 'Organization profile', icon: BuildingIcon },
    { to: '/ngo/status', label: 'Verification', icon: ShieldIcon },
    { to: '/complaints', label: 'My reports', icon: ShieldIcon },
  ],
  admin: [
    { to: '/admin/categories', label: 'Categories', icon: ClipboardIcon },
    { to: '/organizations', label: 'Public directory', icon: SearchIcon },
  ],
};

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

export function Avatar({ name, className = 'size-10 text-base' }: { name: string; className?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-full bg-terracotta-100 font-semibold text-terracotta-700 ring-2 ring-cream-50 ${className}`} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function UserMenu() {
  const { user, logout } = useAuth();
  if (!user) return null;
  const profilePath = user.role === 'donor' ? '/donor/profile' : '/account';

  return (
    <Popover label="Account menu" button={() => <Avatar name={user.name} />}>
      {(close) => (
        <div>
          <div className="flex items-center gap-3 border-b border-cream-300/70 px-4 py-4">
            <Avatar name={user.name} className="size-12 text-lg" />
            <div className="min-w-0">
              <p className="truncate font-semibold">{user.name}</p>
              <p className="truncate text-sm text-ink-500">{user.email}</p>
              <p className="mt-0.5 text-sm font-medium text-forest-700">{roleLabel[user.role]}</p>
            </div>
          </div>
          <div className="p-2">
            <Link to={profilePath} onClick={close} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-base hover:bg-cream-200">
              <UserIcon /> {user.role === 'donor' ? 'My profile' : 'Account settings'}
            </Link>
            {/* Pages that don't fit in the phone tab bar. */}
            {EXTRA_LINKS[user.role].map((l) => (
              <Link key={l.to} to={l.to} onClick={close} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-base hover:bg-cream-200 lg:hidden">
                <l.icon /> {l.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() => {
                close();
                logout();
              }}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-base text-danger-700 hover:bg-danger-50"
            >
              <LogoutIcon /> Log out
            </button>
          </div>
        </div>
      )}
    </Popover>
  );
}
