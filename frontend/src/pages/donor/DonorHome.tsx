import { Link } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { ChevronRightIcon, PinIcon, SearchIcon, UserIcon } from '../../components/icons';
import { EmptyDonationsArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { SetupNudge } from '../../components/SetupNudge';
import { ButtonLink, Card, EmptyState, Skeleton } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { useDocumentTitle } from '../../hooks/useMisc';
import type { DonorProfile } from '../../types';

export function DonorHome() {
  useDocumentTitle('Home');
  const { user } = useAuth();
  const { data, loading } = useFetch<{ profile: DonorProfile }>('/donor/profile');
  const profile = data?.profile;

  const quick = [
    { to: '/donor/addresses', icon: PinIcon, title: 'Pickup addresses', text: profile ? `${profile.addressCount} saved` : 'Where we collect from' },
    { to: '/organizations', icon: SearchIcon, title: 'Find NGOs', text: 'Browse verified organizations' },
    { to: '/donor/profile', icon: UserIcon, title: 'My profile', text: 'Name, mobile, password' },
  ];

  return (
    <>
      <PageHeader eyebrow="Namaste," title={`${user?.name.split(' ')[0] ?? 'Friend'} 👋`} description="Thank you for choosing to give. Here’s everything in one place." />

      <SetupNudge />

      {/* Default address nudge */}
      <Card tone={profile && !profile.defaultAddress ? 'accent' : 'forest'} className="mb-6">
        {loading ? (
          <div className="space-y-2" role="status" aria-label="Loading">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
        ) : profile?.defaultAddress ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-forest-700">Default pickup address</p>
              <p className="mt-1 text-lg font-medium">
                {profile.defaultAddress.line1}, {profile.defaultAddress.city} – {profile.defaultAddress.pincode}
              </p>
            </div>
            <ButtonLink to="/donor/addresses" variant="secondary" size="sm">
              Manage
            </ButtonLink>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-lg font-semibold text-terracotta-700">Add a pickup address</p>
              <p className="text-base text-ink-700">You’ll need one before scheduling your first pickup.</p>
            </div>
            <ButtonLink to="/donor/addresses" variant="accent" size="sm">
              Add address
            </ButtonLink>
          </div>
        )}
      </Card>

      <section aria-label="Quick links" className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {quick.map((q) => (
          <Link key={q.to} to={q.to} className="group rounded-2xl">
            <Card interactive className="flex h-full items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-forest-50 text-forest-700 ring-1 ring-forest-100">
                <q.icon />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{q.title}</span>
                <span className="block text-base text-ink-500">{q.text}</span>
              </span>
              <ChevronRightIcon className="text-ink-500 transition-transform group-hover:translate-x-1" />
            </Card>
          </Link>
        ))}
      </section>

      <h2 className="mb-4 font-display text-2xl font-semibold">My donations</h2>
      <EmptyState
        illustration={<EmptyDonationsArt />}
        title="No donations yet"
        description="Soon you’ll be able to list items and schedule a free pickup right here. Meanwhile, explore the organizations near you."
        action={<ButtonLink to="/organizations">Browse organizations</ButtonLink>}
      />
    </>
  );
}
