import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ReasonDialog } from '../../components/donations/shared';
import { DocIcon, GlobeIcon, MailIcon, PhoneIcon } from '../../components/icons';
import { Alert, Badge, Button, ConfirmDialog, Drawer, Modal, SkeletonCard, StatusBadge, Textarea, cx, useToast } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { formatDate, formatDateTime, formatPhone } from '../../hooks/useMisc';
import { api, ApiError } from '../../lib/api';
import { orgTypeLabel, type AdminOrgDetail, type VerificationLogEntry } from '../../types';

type Decision = 'approve' | 'reject' | 'revoke';

/**
 * Full submission + verification history for one organization, with the
 * admin actions allowed for its current status:
 *   pending → Approve / Reject      verified → Revoke      rejected → (waiting for the NGO)
 */
export function OrgReviewDrawer({ orgId, onClose, onChanged }: { orgId: string | null; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const { data, loading, error, setData } = useFetch<AdminOrgDetail>(orgId ? `/admin/organizations/${orgId}` : null);
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [reasonFor, setReasonFor] = useState<'reject' | 'revoke' | null>(null);
  const [suspending, setSuspending] = useState(false);

  const org = data?.organization;

  async function decide(decision: Decision, reason?: string) {
    try {
      const res = await api<AdminOrgDetail>(`/admin/organizations/${orgId}/verify`, { method: 'PATCH', body: { decision, reason } });
      setData(res);
      onChanged();
      toast.success(
        decision === 'approve'
          ? `${res.organization.name} is now verified. They’ve been notified.`
          : decision === 'reject'
            ? `Sent back to ${res.organization.name} with your reason.`
            : `Verification revoked for ${res.organization.name}.`,
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Action failed. Please try again.');
      throw err;
    }
  }

  const footer =
    org && org.verificationStatus === 'pending' ? (
      <>
        <Button variant="quiet" className="!text-danger-700 hover:!bg-danger-50" onClick={() => setReasonFor('reject')}>
          Reject…
        </Button>
        <Button onClick={() => setConfirmApprove(true)}>Approve</Button>
      </>
    ) : org && org.verificationStatus === 'verified' ? (
      <Button variant="danger" onClick={() => setReasonFor('revoke')}>
        Revoke verification…
      </Button>
    ) : undefined;

  return (
    <>
      <Drawer
        open={orgId !== null}
        onClose={onClose}
        width="lg"
        title={org?.name ?? 'Organization'}
        subtitle={
          org && (
            <span className="flex flex-wrap items-center gap-2">
              <StatusBadge status={org.verificationStatus} />
              <Badge tone="accent">{orgTypeLabel[org.type]}</Badge>
              {org.suspended && <Badge tone="danger">Suspended</Badge>}
            </span>
          )
        }
        footer={footer}
      >
        {loading && !data ? (
          <SkeletonCard lines={8} label="Loading organization" />
        ) : error ? (
          <Alert>{error.message}</Alert>
        ) : org && data ? (
          <div className="space-y-6">
            {org.verificationStatus === 'rejected' && org.rejectionReason && (
              <Alert tone="warning" title="Waiting for the organization to resubmit">
                Your reason: {org.rejectionReason}
              </Alert>
            )}

            <Section title="Organization">
              <Item k="NGO Darpan ID" v={org.registrationNo ?? 'Not provided (individual)'} mono />
              <Item k="About" v={org.description ?? '—'} />
              <Item k="Accepts" v={org.categories.map((c) => c.name).join(', ') || '—'} />
              <Item k="Collects in" v={org.serviceCities.join(', ')} />
            </Section>

            <Section title="Contact & location">
              <Item k="Contact person" v={org.contactPerson ?? '—'} />
              <Item k="Contact mobile" v={org.contactPhone ? <a className="inline-flex items-center gap-1.5 font-medium text-forest-700 underline" href={`tel:${org.contactPhone}`}><PhoneIcon size={18} />{formatPhone(org.contactPhone)}</a> : '—'} />
              <Item k="Address" v={org.address ? [org.address.line1, org.address.landmark, `${org.address.city} – ${org.address.pincode}`].filter(Boolean).join(', ') : '—'} />
              <Item k="Website" v={org.website ? <ExternalLink href={org.website} icon={<GlobeIcon size={18} />} /> : '—'} />
              <Item k="Document" v={org.documentUrl ? <ExternalLink href={org.documentUrl} icon={<DocIcon size={18} />} label="Open document link" /> : 'Not provided'} />
            </Section>

            {data.account && (
              <Section title="Account">
                <Item k="Name" v={data.account.name} />
                <Item k="Email" v={<a className="inline-flex items-center gap-1.5 font-medium text-forest-700 underline" href={`mailto:${data.account.email}`}><MailIcon size={18} />{data.account.email}</a>} />
                <Item k="Joined" v={formatDate(data.account.createdAt)} />
              </Section>
            )}

            <Section title="Suspension">
              <p className="text-base text-ink-700">
                {org.suspended
                  ? 'Suspended: hidden from donors and blocked from new requests. Its active donations are flagged for review.'
                  : 'Suspending hides the organization from donors, blocks new requests and flags its active donations for review.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant={org.suspended ? 'secondary' : 'danger'} onClick={() => setSuspending(true)}>
                  {org.suspended ? 'Unsuspend…' : 'Suspend…'}
                </Button>
                <Link to={`/admin/donations?orgId=${org.id}`} className="inline-flex min-h-11 items-center font-semibold text-forest-700 underline underline-offset-4">
                  See its donations
                </Link>
              </div>
            </Section>

            <Section title="History">
              <Timeline history={data.history} firstSubmittedAt={org.createdAt} />
            </Section>
          </div>
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={confirmApprove}
        onClose={() => setConfirmApprove(false)}
        onConfirm={() => decide('approve')}
        title="Approve this organization?"
        confirmLabel="Approve & notify"
        message={
          <>
            <p>
              <strong>{org?.name}</strong> will appear in the public directory and can receive donations.
            </p>
            <p className="mt-2">Make sure the Darpan ID and details look right.</p>
          </>
        }
      />

      <ReasonDialog
        open={suspending}
        onClose={() => setSuspending(false)}
        onSubmit={async (reason) => {
          try {
            const res = await api<AdminOrgDetail>(`/admin/organizations/${orgId}/${org?.suspended ? 'unsuspend' : 'suspend'}`, { method: 'PATCH', body: { reason } });
            setData(res);
            onChanged();
            toast.success(org?.suspended ? 'Organization is active again.' : 'Organization suspended. Its active donations are flagged for review.');
          } catch (err) {
            throw new Error(err instanceof ApiError ? (err.fieldErrors.reason ?? err.message) : 'Something went wrong.');
          }
        }}
        title={org?.suspended ? `Unsuspend ${org?.name}?` : `Suspend ${org?.name}?`}
        description={org?.suspended ? 'Donors will be able to find and choose them again.' : 'The organization is told why. Donors with active donations are told it’s under review.'}
        label="Reason (at least 10 characters)"
        required
        confirmLabel={org?.suspended ? 'Unsuspend' : 'Suspend'}
        tone={org?.suspended ? 'primary' : 'danger'}
      />

      <ReasonModal
        kind={reasonFor}
        orgName={org?.name ?? ''}
        onClose={() => setReasonFor(null)}
        onSubmit={(reason) => decide(reasonFor!, reason)}
      />
    </>
  );
}

function ReasonModal({
  kind,
  orgName,
  onClose,
  onSubmit,
}: {
  kind: 'reject' | 'revoke' | null;
  orgName: string;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (reason.trim().length < 10) {
      setError('Explain the reason in at least 10 characters. The organization will see it.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(reason.trim());
      setReason('');
      setError(undefined);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors.reason) setError(err.fieldErrors.reason);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={kind !== null}
      onClose={() => {
        setError(undefined);
        onClose();
      }}
      dismissible={!busy}
      title={kind === 'revoke' ? 'Revoke verification' : 'Reject this submission'}
      description={
        kind === 'revoke'
          ? `${orgName} will be hidden from donors until they update their profile and you approve it again.`
          : `${orgName} will be asked to make changes and resubmit.`
      }
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void submit()} loading={busy}>
            {kind === 'revoke' ? 'Revoke & notify' : 'Reject & notify'}
          </Button>
        </>
      }
    >
      <Textarea
        label="Reason (shown to the organization)"
        required
        rows={4}
        maxLength={1000}
        showCount
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          if (error) setError(undefined);
        }}
        error={error}
        hint="Be specific and kind. Say what needs to change so they can fix it."
        placeholder="e.g. The Darpan ID belongs to a different organization. Please check and update it."
      />
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 font-display text-lg font-semibold">{title}</h3>
      <dl className="divide-y divide-cream-300/60 rounded-2xl bg-cream-100/70 px-4 ring-1 ring-inset ring-cream-300/60">{children}</dl>
    </section>
  );
}

function Item({ k, v, mono }: { k: string; v: ReactNode; mono?: boolean }) {
  return (
    <div className="grid gap-0.5 py-2.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
      <dt className="text-sm font-semibold text-ink-500">{k}</dt>
      <dd className={cx('min-w-0 whitespace-pre-line break-words text-base', mono && 'font-mono tracking-wide')}>{v}</dd>
    </div>
  );
}

function ExternalLink({ href, icon, label }: { href: string; icon: ReactNode; label?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 break-all font-medium text-forest-700 underline">
      {icon}
      {label ?? href}
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

const DECISION_META: Record<VerificationLogEntry['decision'], { label: string; dot: string }> = {
  approve: { label: 'Approved', dot: 'bg-forest-600' },
  reject: { label: 'Rejected', dot: 'bg-danger-600' },
  revoke: { label: 'Verification revoked', dot: 'bg-danger-600' },
  reopen: { label: 'Resubmitted for review', dot: 'bg-saffron-400' },
};

/**
 * Newest first. The original submission is drawn at the bottom from the
 * organization's creation time (submitted_at moves on every resubmission,
 * which the log already records as "Resubmitted for review").
 */
function Timeline({ history, firstSubmittedAt }: { history: VerificationLogEntry[]; firstSubmittedAt: string }) {
  return (
    <ol className="relative ml-2 space-y-5 border-l-2 border-cream-300 py-1 pl-6">
      {history.map((h) => (
        <li key={h.id} className="relative">
          <span className={cx('absolute -left-[1.95rem] top-1.5 size-3.5 rounded-full ring-4 ring-cream-50', DECISION_META[h.decision].dot)} aria-hidden />
          <p className="font-semibold">
            {DECISION_META[h.decision].label}
            {h.admin && <span className="font-normal text-ink-500"> by {h.admin.name}</span>}
          </p>
          <p className="text-sm text-ink-500">{formatDateTime(h.createdAt)}</p>
          {h.reason && <p className="mt-1 rounded-xl bg-cream-100 px-3 py-2 text-base text-ink-700">{h.reason}</p>}
        </li>
      ))}
      <li className="relative">
        <span className="absolute -left-[1.95rem] top-1.5 size-3.5 rounded-full bg-ink-500 ring-4 ring-cream-50" aria-hidden />
        <p className="font-semibold">Submitted</p>
        <p className="text-sm text-ink-500">{formatDateTime(firstSubmittedAt)}</p>
      </li>
    </ol>
  );
}
