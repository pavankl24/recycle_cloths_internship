import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { homePath } from '../../types';
import { Logo } from '../Logo';
import { ButtonLink, cx } from '../ui';

/** Layout for public pages (landing, login, register, directory). */
export function PublicLayout() {
  const { user } = useAuth();

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded-xl bg-cream-50 p-3 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-cream-300/50 bg-cream-100/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-page items-center justify-between gap-3 px-4 sm:h-[4.5rem] sm:px-6 lg:px-10">
          <Link to="/" className="rounded-xl">
            <Logo />
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
            <NavLink
              to="/organizations"
              className={({ isActive }) =>
                cx(
                  'hidden min-h-11 items-center rounded-xl px-3 text-base font-semibold transition-colors md:flex',
                  isActive ? 'text-forest-800' : 'text-ink-700 hover:bg-cream-200 hover:text-ink-900',
                )
              }
            >
              Find NGOs
            </NavLink>
            {user ? (
              <ButtonLink to={homePath[user.role]} size="sm">
                My dashboard
              </ButtonLink>
            ) : (
              <>
                <ButtonLink to="/login" variant="quiet" size="sm" className="hidden sm:inline-flex">
                  Log in
                </ButtonLink>
                <ButtonLink to="/register" size="sm">
                  Sign up
                </ButtonLink>
              </>
            )}
          </nav>
        </div>
      </header>

      <main id="main" className="flex-1">
        <Outlet />
      </main>

      <Footer />
    </div>
  );
}

function Footer() {
  return (
    <footer className="mt-16 bg-forest-900 text-forest-100">
      <div className="mx-auto grid max-w-page gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:px-10 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <span className="inline-flex rounded-2xl bg-cream-50 px-3 py-2">
            <Logo />
          </span>
          <p className="mt-4 max-w-sm text-base text-forest-100/85">
            A free, community-run way to give unused clothes and household things to people who need them, through verified
            organizations near you.
          </p>
        </div>
        <div>
          <p className="font-display text-lg font-semibold text-white">Give</p>
          <ul className="mt-3 space-y-2 text-base">
            <li><Link className="hover:text-white hover:underline" to="/register?role=donor">Become a donor</Link></li>
            <li><Link className="hover:text-white hover:underline" to="/organizations">Find verified NGOs</Link></li>
            <li><Link className="hover:text-white hover:underline" to="/login">Log in</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-display text-lg font-semibold text-white">Receive</p>
          <ul className="mt-3 space-y-2 text-base">
            <li><Link className="hover:text-white hover:underline" to="/register?role=ngo">Register your NGO</Link></li>
            <li><a className="hover:text-white hover:underline" href="/#trust">How we verify</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-page px-4 py-5 text-sm text-forest-100/70 sm:px-6 lg:px-10">
          No payments, no fundraising, no resale. Just neighbours helping neighbours.
        </p>
      </div>
    </footer>
  );
}
