import { Link } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { ChevronRightIcon, GiftIcon, PinIcon, SearchIcon, UserIcon } from '../../components/icons';
import { EmptyDonationsArt } from '../../components/illustrations';
import { WelcomeBanner } from '../../components/WelcomeBanner';
import { SetupNudge } from '../../components/SetupNudge';
import { ButtonLink, Card, EmptyState, Skeleton, SkeletonCard } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { useDocumentTitle } from '../../hooks/useMisc';
import type { DonationPage, DonorProfile } from '../../types';
import { DonationCard } from './MyDonations';

export function DonorHome() {
  useDocumentTitle('Home');
  const { user } = useAuth();
  const { data, loading } = useFetch<{ profile: DonorProfile }>('/donor/profile');
  const { data: recent, loading: recentLoading } = useFetch<DonationPage>('/donations?pageSize=3');
  const profile = data?.profile;

  const quick = [
    { to: '/donor/donate', icon: GiftIcon, title: 'Donate items', text: 'List items, choose an NGO' },
    { to: '/donor/addresses', icon: PinIcon, title: 'Pickup addresses', text: profile ? `${profile.addressCount} saved` : 'Where we collect from' },
    { to: '/organizations', icon: SearchIcon, title: 'Find NGOs', text: 'Browse verified organizations' },
    { to: '/donor/profile', icon: UserIcon, title: 'My profile', text: 'Name, mobile, password' },
  ];

  return (
    <>
      <WelcomeBanner eyebrow="Namaste," title={user?.name.split(' ')[0] ?? 'Friend'} description="Thank you for choosing to give. Here’s everything in one place." />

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
              <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">Default pickup address</p>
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
              <p className="text-lg font-semibold text-aqua-700">Add a pickup address</p>
              <p className="text-base text-ink-700">You’ll need one before sending your first donation.</p>
            </div>
            <ButtonLink to="/donor/addresses" variant="accent" size="sm">
              Add address
            </ButtonLink>
          </div>
        )}
      </Card>

      <section aria-label="Quick links" className="mb-8 grid gap-4 sm:grid-cols-2">
        {quick.map((q) => (
          <Link key={q.to} to={q.to} className="group rounded-2xl">
            <Card interactive className="flex h-full items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-indigo-600 text-white shadow-glow transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110">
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

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-2xl font-semibold">My donations</h2>
        {recent && recent.total > 0 && (
          <Link to="/donor/donations" className="font-semibold text-brand-700 underline underline-offset-4">
            See all {recent.total}
          </Link>
        )}
      </div>
      {recentLoading && !recent ? (
        <SkeletonCard lines={2} />
      ) : recent && recent.items.length > 0 ? (
        <ul className="grid gap-4">
          {recent.items.map((d) => (
            <li key={d.id}>
              <DonationCard d={d} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          illustration={<EmptyDonationsArt />}
          title="No donations yet"
          description="List the clothes and household items you’d like to give and choose a verified organization near you. Pickup is free."
          action={<ButtonLink to="/donor/donate" icon={<GiftIcon size={20} />}>Donate items</ButtonLink>}
        />
      )}
    </>
  );
}
