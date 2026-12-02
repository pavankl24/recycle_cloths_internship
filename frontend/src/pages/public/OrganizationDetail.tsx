import { Link, useParams } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { ArrowLeftIcon, GlobeIcon, PinIcon, ShieldIcon } from '../../components/icons';
import { NoResultsArt } from '../../components/illustrations';
import { Badge, ButtonLink, Card, EmptyState, Skeleton, SkeletonCard } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { formatDate, useDocumentTitle } from '../../hooks/useMisc';
import { orgTypeLabel, type PublicOrg } from '../../types';

export function OrganizationDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data, loading, error } = useFetch<{ organization: PublicOrg }>(`/organizations/${id}`);
  const org = data?.organization;
  useDocumentTitle(org?.name ?? 'Organization');

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <Link to="/organizations" className="inline-flex min-h-11 items-center gap-2 rounded-xl text-base font-semibold text-forest-700 hover:text-forest-900">
        <ArrowLeftIcon size={20} /> All organizations
      </Link>

      {loading ? (
        <div className="mt-6 space-y-4" role="status" aria-label="Loading organization">
          <Skeleton className="h-12 w-2/3" />
          <SkeletonCard lines={5} />
        </div>
      ) : error || !org ? (
        <EmptyState
          className="mt-6"
          illustration={<NoResultsArt />}
          title="We couldn’t find that organization"
          description="It may have been removed, or it’s not verified yet."
          action={<ButtonLink to="/organizations">Browse organizations</ButtonLink>}
        />
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-6">
            <header>
              <div className="flex flex-wrap gap-2">
                <Badge tone="accent">{orgTypeLabel[org.type]}</Badge>
                <Badge tone="success">
                  <ShieldIcon size={16} /> Verified{org.verifiedAt && ` · ${formatDate(org.verifiedAt)}`}
                </Badge>
              </div>
              <h1 className="mt-3 text-4xl font-semibold sm:text-5xl">{org.name}</h1>
              <p className="mt-2 flex items-center gap-2 text-lg text-ink-700">
                <PinIcon /> {org.city}
              </p>
            </header>

            {org.description && (
              <Card>
                <h2 className="font-display text-xl font-semibold">About</h2>
                <p className="mt-2 whitespace-pre-line text-base text-ink-700">{org.description}</p>
              </Card>
            )}

            <Card>
              <h2 className="font-display text-xl font-semibold">What they accept</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {org.categories.map((c) => (
                  <li key={c.id} className="rounded-full bg-forest-50 px-3.5 py-1.5 text-base font-medium text-forest-800 ring-1 ring-forest-100">
                    {c.name}
                  </li>
                ))}
              </ul>
              <h2 className="mt-6 font-display text-xl font-semibold">Picks up in</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {org.serviceCities.map((c) => (
                  <li key={c} className="rounded-full bg-cream-200 px-3.5 py-1.5 text-base text-ink-700">
                    {c}
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <Card tone="forest">
              <p className="font-display text-xl font-semibold">Want to donate?</p>
              {user?.role === 'donor' ? (
                <>
                  <p className="mt-2 text-base text-ink-700">
                    Scheduling a pickup with an organization opens in the next release. Make sure your pickup address is saved.
                  </p>
                  <ButtonLink to="/donor/addresses" className="mt-4 w-full" variant="secondary">
                    Check my addresses
                  </ButtonLink>
                </>
              ) : user ? (
                <p className="mt-2 text-base text-ink-700">Donor accounts can send items to this organization.</p>
              ) : (
                <>
                  <p className="mt-2 text-base text-ink-700">Create a free donor account to send items with doorstep pickup.</p>
                  <ButtonLink to="/register?role=donor" className="mt-4 w-full">
                    Sign up to donate
                  </ButtonLink>
                </>
              )}
            </Card>
            {org.website && (
              <a
                href={org.website}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="flex min-h-12 items-center gap-2 rounded-2xl bg-cream-50 px-4 text-base font-semibold text-forest-700 shadow-soft ring-1 ring-cream-300/70 hover:bg-forest-50"
              >
                <GlobeIcon /> Visit website <span className="sr-only">(opens in a new tab)</span>
              </a>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
