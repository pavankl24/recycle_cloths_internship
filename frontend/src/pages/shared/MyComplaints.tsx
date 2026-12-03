import { Link } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { complaintStatusMeta } from '../../components/donations/shared';
import { EmptyQueueArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Badge, Card, EmptyState, SkeletonCard } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { formatDateTime, useDocumentTitle } from '../../hooks/useMisc';
import { complaintTypeLabel, type Complaint } from '../../types';

/** Problems the signed-in donor or NGO has reported, with their status. */
export function MyComplaints() {
  useDocumentTitle('My reports');
  const { user } = useAuth();
  const { data, loading, error } = useFetch<{ complaints: Complaint[] }>('/complaints/mine');
  const link = (c: Complaint) => (user?.role === 'ngo' ? `/ngo/requests/${c.donationId}` : `/donor/donations/${c.donationId}`);
  return (
    <>
      <PageHeader title="My reports" description="Problems you reported on a donation and what our team decided." />
      {error ? (
        <Alert>{error.message}</Alert>
      ) : loading && !data ? (
        <SkeletonCard lines={3} />
      ) : !data?.complaints.length ? (
        <EmptyState illustration={<EmptyQueueArt />} title="No reports" description="If something goes wrong with a donation, use “Report a problem” on its page." />
      ) : (
        <ul className="grid gap-3">
          {data.complaints.map((c) => (
            <li key={c.id}>
              <Card>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={complaintStatusMeta[c.status].tone} dot>
                    {complaintStatusMeta[c.status].label}
                  </Badge>
                  <Badge>{complaintTypeLabel[c.type]}</Badge>
                  <span className="text-sm text-ink-500">{formatDateTime(c.createdAt)}</span>
                </div>
                <p className="mt-2 text-base">{c.description}</p>
                {c.resolutionNote && (
                  <p className="mt-2 rounded-xl bg-forest-50 px-3 py-2 text-base text-forest-800 ring-1 ring-inset ring-forest-100">
                    Our team: “{c.resolutionNote}”
                  </p>
                )}
                <Link to={link(c)} className="mt-2 inline-block font-semibold text-forest-700 underline underline-offset-4">
                  View donation
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
