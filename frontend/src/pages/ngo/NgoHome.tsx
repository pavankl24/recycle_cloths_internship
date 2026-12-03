import { Link } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { PinIcon } from '../../components/icons';
import { EmptyDonationsArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { SetupNudge } from '../../components/SetupNudge';
import { Alert, ButtonLink, Card, EmptyState, SkeletonCard, StatusBadge } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { useDocumentTitle } from '../../hooks/useMisc';
import { orgTypeLabel, type NgoRequestPage } from '../../types';
import { OrgStatusBanner } from './OrgStatusBanner';
import { RequestCard } from './RequestsInbox';
import { useMyOrg } from './useMyOrg';

export function NgoHome() {
  useDocumentTitle('Home');
  const { user } = useAuth();
  const { org, loading, error } = useMyOrg();
  const requests = useFetch<NgoRequestPage>(org ? '/ngo/requests?status=pending&pageSize=3' : null);

  return (
    <>
      <PageHeader eyebrow="Namaste," title={`${user?.name.split(' ')[0] ?? 'Friend'} 👋`} description="Manage your organization and the donations coming your way." />
      {loading ? (
        <SkeletonCard lines={3} />
      ) : error ? (
        <Alert>{error.message}</Alert>
      ) : (
        <>
          <SetupNudge />
          <OrgStatusBanner org={org} />
          {org && (
            <Card className="mb-8">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wide text-ink-500">{orgTypeLabel[org.type]}</p>
                  <h2 className="mt-1 font-display text-2xl font-semibold">{org.name}</h2>
                  <p className="mt-1 flex items-center gap-1.5 text-base text-ink-700">
                    <PinIcon size={18} /> {[org.city, ...org.serviceCities.filter((c) => c !== org.city)].join(' · ')}
                  </p>
                </div>
                <StatusBadge status={org.verificationStatus} />
              </div>
              {org.categories.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="You accept">
                  {org.categories.map((c) => (
                    <li key={c.id} className="rounded-full bg-cream-200 px-3 py-1 text-sm text-ink-700">
                      {c.name}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-5 flex flex-wrap gap-2 border-t border-cream-300/70 pt-4">
                <ButtonLink to="/ngo/onboarding" variant="secondary" size="sm">
                  Edit profile
                </ButtonLink>
                <ButtonLink to="/ngo/status" variant="ghost" size="sm">
                  Verification details
                </ButtonLink>
              </div>
            </Card>
          )}
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-2xl font-semibold">New donation requests</h2>
            {org && (
              <Link to="/ngo/requests" className="font-semibold text-forest-700 underline underline-offset-4">
                All requests
              </Link>
            )}
          </div>
          {org && requests.loading && !requests.data ? (
            <SkeletonCard lines={2} />
          ) : requests.data && requests.data.items.length > 0 ? (
            <ul className="grid gap-4">
              {requests.data.items.map((r) => (
                <li key={r.donationId}>
                  <RequestCard r={r} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              illustration={<EmptyDonationsArt />}
              title="No new requests"
              description={
                org?.verificationStatus === 'verified'
                  ? 'When donors choose you, their requests appear here to accept or decline.'
                  : 'Once you’re verified, donors can choose you and their requests will appear here.'
              }
            />
          )}
        </>
      )}
    </>
  );
}
