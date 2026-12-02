import type { ReactNode } from 'react';
import { CheckIcon } from '../../components/icons';
import { EmptyDonationsArt, PendingArt, RejectedArt, VerifiedArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, ButtonLink, Card, EmptyState, SkeletonCard, StatusBadge } from '../../components/ui';
import { formatDate, useDocumentTitle } from '../../hooks/useMisc';
import { useMyOrg } from './useMyOrg';

export function VerificationStatus() {
  useDocumentTitle('Verification status');
  const { org, loading, error } = useMyOrg();

  if (loading) return <SkeletonCard lines={5} label="Loading verification status" />;
  if (error) return <Alert title="We couldn’t load your status.">{error.message}</Alert>;
  if (!org) {
    return (
      <>
        <PageHeader title="Verification" />
        <EmptyState
          illustration={<EmptyDonationsArt />}
          title="You haven’t submitted a profile yet"
          description="Tell us about your organization. It takes about 5 minutes."
          action={<ButtonLink to="/ngo/onboarding">Set up your profile</ButtonLink>}
        />
      </>
    );
  }

  const status = org.verificationStatus;
  return (
    <>
      <PageHeader title="Verification" description={org.name} actions={<StatusBadge status={status} className="self-start text-base" />} />
      <Card padding="lg" className="overflow-hidden">
        <div className="grid items-center gap-8 md:grid-cols-[16rem_1fr]">
          <div className="mx-auto w-full max-w-64">
            {status === 'pending' && <PendingArt />}
            {status === 'verified' && <VerifiedArt />}
            {status === 'rejected' && <RejectedArt />}
          </div>
          <div aria-live="polite">
            {status === 'pending' && (
              <StateCopy
                title="We’re reviewing your profile"
                text={`Submitted ${org.submittedAt ? formatDate(org.submittedAt) : 'recently'}. Reviews usually take 1–2 working days.`}
              >
                <Checklist
                  items={[
                    { done: true, text: 'Profile submitted' },
                    { done: false, text: 'Our team checks your Darpan ID and details' },
                    { done: false, text: 'You get a notification with the outcome' },
                  ]}
                />
                <ButtonLink to="/ngo/onboarding" variant="secondary" className="mt-6">
                  Edit details
                </ButtonLink>
              </StateCopy>
            )}
            {status === 'verified' && (
              <StateCopy
                title="You’re verified! 🎉"
                text={`Since ${org.verifiedAt ? formatDate(org.verifiedAt) : 'recently'}, donors can find ${org.name} in the directory and choose you for their donations.`}
              >
                <div className="mt-6 flex flex-wrap gap-3">
                  <ButtonLink to={`/organizations/${org.id}`}>See your public page</ButtonLink>
                  <ButtonLink to="/ngo/onboarding" variant="secondary">
                    Update profile
                  </ButtonLink>
                </div>
              </StateCopy>
            )}
            {status === 'rejected' && (
              <StateCopy title="A few changes are needed" text="Our team couldn’t approve your profile yet. Here’s what they said:">
                <blockquote className="mt-4 rounded-2xl border-l-4 border-terracotta-500 bg-terracotta-50 px-4 py-3 text-base text-ink-900">
                  {org.rejectionReason}
                </blockquote>
                <p className="mt-4 text-base text-ink-700">Update your details and resubmit. It goes straight back into the review queue.</p>
                <ButtonLink to="/ngo/onboarding" className="mt-6">
                  Edit & resubmit
                </ButtonLink>
              </StateCopy>
            )}
          </div>
        </div>
      </Card>
      {org.suspended && (
        <Alert tone="error" className="mt-5" title="Your organization is suspended">
          It’s hidden from donors. Please contact support.
        </Alert>
      )}
    </>
  );
}

function StateCopy({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div>
      <h2 className="font-display text-3xl font-semibold">{title}</h2>
      <p className="mt-2 text-lg text-ink-700">{text}</p>
      {children}
    </div>
  );
}

function Checklist({ items }: { items: { done: boolean; text: string }[] }) {
  return (
    <ol className="mt-5 space-y-3">
      {items.map((i) => (
        <li key={i.text} className="flex items-center gap-3 text-base">
          <span
            className={
              i.done
                ? 'grid size-7 place-items-center rounded-full bg-forest-600 text-white'
                : 'grid size-7 place-items-center rounded-full bg-cream-200 ring-1 ring-cream-300'
            }
          >
            {i.done && <CheckIcon size={16} />}
          </span>
          <span className={i.done ? 'text-ink-900' : 'text-ink-700'}>{i.text}</span>
        </li>
      ))}
    </ol>
  );
}
