import { Link, Outlet } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { dashboardPath } from '../types';
import { Button, ButtonLink } from './ui';

export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded-lg focus:bg-white focus:p-3">
        Skip to content
      </a>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-3 sm:px-4">
          <Link to={user ? dashboardPath[user.role] : '/'} className="flex min-h-12 items-center gap-2 whitespace-nowrap text-lg font-bold text-brand-800 sm:text-xl">
            <span aria-hidden className="grid size-9 place-items-center rounded-lg bg-brand-700 text-white">♥</span>
            Donate &amp; Reuse
          </Link>
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Account">
            {user ? (
              <Button variant="secondary" onClick={() => logout()} className="!px-3 sm:!px-5">
                Log out
              </Button>
            ) : (
              <>
                {/* Hidden on phones to keep the header on one line; pages link to login. */}
                <span className="hidden sm:block">
                  <ButtonLink to="/login" variant="ghost">
                    Log in
                  </ButtonLink>
                </span>
                <ButtonLink to="/register" className="!px-3 sm:!px-5">Sign up</ButtonLink>
              </>
            )}
          </nav>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-10">
        <Outlet />
      </main>

      <footer className="border-t border-stone-200 bg-white py-6 text-center text-base text-stone-600">
        Free to use. No payments, no resale — just giving.
      </footer>
    </div>
  );
}
