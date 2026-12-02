import { ClockIcon, EditIcon, ShieldIcon } from '../../components/icons';
import { ButtonLink, cx } from '../../components/ui';
import { formatDate } from '../../hooks/useMisc';
import type { PrivateOrg } from '../../types';

/**
 * Persistent banner on the NGO dashboard until the organization is verified.
 * Returns nothing once verified (the status page celebrates that instead).
 */
export function OrgStatusBanner({ org }: { org: PrivateOrg | null }) {
  if (org?.verificationStatus === 'verified' && !org.suspended) return null;

  const content = !org
    ? {
        tone: 'bg-terracotta-50 ring-terracotta-100',
        iconBox: 'bg-terracotta-600 text-white',
        icon: <EditIcon />,
        title: 'Finish setting up your organization',
        text: 'Donors can only find you after you complete your profile and our team verifies it.',
        cta: <ButtonLink to="/ngo/onboarding" variant="accent" size="sm">Set up profile</ButtonLink>,
      }
    : org.suspended
      ? {
          tone: 'bg-danger-50 ring-danger-600/20',
          iconBox: 'bg-danger-600 text-white',
          icon: <ShieldIcon />,
          title: 'Your organization is suspended',
          text: 'It is hidden from donors. Please contact support to resolve this.',
          cta: null,
        }
      : org.verificationStatus === 'rejected'
        ? {
            tone: 'bg-danger-50 ring-danger-600/20',
            iconBox: 'bg-danger-600 text-white',
            icon: <EditIcon />,
            title: 'A few changes are needed',
            text: org.rejectionReason ?? 'Please review your profile and resubmit.',
            cta: <ButtonLink to="/ngo/onboarding" size="sm">Edit & resubmit</ButtonLink>,
          }
        : {
            tone: 'bg-saffron-50 ring-saffron-300',
            iconBox: 'bg-saffron-400 text-ink-900',
            icon: <ClockIcon />,
            title: 'Your profile is waiting for review',
            text: `Submitted ${org.submittedAt ? formatDate(org.submittedAt) : 'recently'}. Reviews usually take 1–2 working days. We’ll notify you here.`,
            cta: <ButtonLink to="/ngo/status" variant="secondary" size="sm">View status</ButtonLink>,
          };

  return (
    <div role="status" className={cx('mb-6 flex flex-col gap-4 rounded-2xl p-4 ring-1 ring-inset sm:flex-row sm:items-center sm:p-5', content.tone)}>
      <span className={cx('grid size-12 shrink-0 place-items-center rounded-2xl', content.iconBox)}>{content.icon}</span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-xl font-semibold">{content.title}</p>
        <p className="mt-0.5 text-base text-ink-700">{content.text}</p>
      </div>
      {content.cta}
    </div>
  );
}
