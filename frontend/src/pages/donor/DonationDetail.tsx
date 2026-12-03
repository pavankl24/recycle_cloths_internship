import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { DonationStatusBadge, DonationTimeline, ItemList, ReasonDialog, itemCountLabel } from '../../components/donations/shared';
import { ArrowLeftIcon, EditIcon, PinIcon, ShieldIcon, TrashIcon } from '../../components/icons';
import { ImpactCard, RatingCard } from '../../components/donations/Outcome';
import { ReportProblem } from '../../components/donations/ReportProblem';
import { SchedulePanel } from '../../components/donations/SchedulePanel';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Button, ButtonLink, Card, CardHeader, ConfirmDialog, PageSkeleton, useToast } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { formatDate, formatDateTime, useDocumentTitle } from '../../hooks/useMisc';
import { fmtSlot } from '../../lib/time';
import { api, ApiError } from '../../lib/api';
import { orgTypeLabel, type DonationDetail as Detail } from '../../types';

export function DonationDetail() {
  useDocumentTitle('Donation');
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, loading, error, setData, reload } = useFetch<{ donation: Detail }>(`/donations/${id}`);
  const [cancelling, setCancelling] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (loading && !data) return <PageSkeleton />;
  if (error || !data) {
    return (
      <Alert title={error?.status === 404 ? 'Donation not found' : 'We couldn’t load this donation.'}>
        {error?.message} <Link to="/donor/donations" className="font-semibold underline">Back to my donations</Link>
      </Alert>
    );
  }
  const d = data.donation;
  const totalItems = d.items.reduce((s, i) => s + i.quantity, 0);
  const lastRequest = d.requests.at(-1);

  async function cancel(reason: string) {
    try {
      const res = await api<{ donation: Detail }>(`/donations/${d.id}/cancel`, { method: 'POST', body: { reason: reason || null } });
      setData(res);
      toast.success('Donation cancelled.');
    } catch (err) {
      throw new Error(err instanceof ApiError ? (err.fieldErrors.reason ?? err.message) : 'Could not cancel the donation.');
    }
  }

  async function remove() {
    try {
      await api(`/donations/${d.id}`, { method: 'DELETE' });
      toast.success('Draft deleted.');
      navigate('/donor/donations');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the draft.');
      throw err;
    }
  }

  return (
    <>
      <Link to="/donor/donations" className="mb-4 inline-flex items-center gap-1.5 font-semibold text-forest-700 hover:text-forest-900">
        <ArrowLeftIcon size={18} /> My donations
      </Link>
      <PageHeader
        title={`${itemCountLabel(totalItems)} ${d.status === 'COLLECTED' || d.status === 'DISTRIBUTED' ? 'donated' : 'to donate'}`}
        description={`Started ${formatDate(d.createdAt)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 self-start">
            <DonationStatusBadge status={d.status} className="text-base" />
            {d.status !== 'DRAFT' && <ReportProblem donationId={d.id} onReported={reload} inProgress={['REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED'].includes(d.status)} />}
          </div>
        }
      />

      {/* What happens next */}
      <StatusBanner d={d} lastOrg={lastRequest?.organization.name} />

      {d.status === 'DISTRIBUTED' && (
        <div className="mb-5 grid gap-5 lg:grid-cols-2">
          <ImpactCard d={d} />
          <RatingCard d={d} onRated={setData} />
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          {(d.status === 'ACCEPTED' || d.status === 'SCHEDULED') && (
            <SchedulePanel
              viewer="donor"
              donationId={d.id}
              status={d.status}
              info={d}
              counterpart={d.organization?.name ?? 'The organization'}
              location={d.pickupAddress ? `${d.pickupAddress.line1}, ${d.pickupAddress.city} ${d.pickupAddress.pincode}` : undefined}
              canPropose={d.actions.proposeSlot}
              canReschedule={d.actions.reschedule}
              onChanged={reload}
            />
          )}
          <Card>
            <CardHeader
              title="Items"
              action={
                d.actions.edit && (
                  <ButtonLink to={`/donor/donate/${d.id}`} size="sm" variant="ghost" icon={<EditIcon size={18} />}>
                    Edit
                  </ButtonLink>
                )
              }
            />
            <ItemList items={d.items} />
          </Card>

          <Card>
            <CardHeader title="Timeline" description="Every change to this donation, oldest first." />
            <DonationTimeline history={d.history} viewer="donor" requestOrgNames={d.requests.map((r) => r.organization.name)} slots={d.slots} />
          </Card>
        </div>

        <div className="space-y-5">
          {d.organization && (
            <Card>
              <p className="text-sm font-semibold uppercase tracking-wide text-ink-500">
                {d.status === 'REJECTED' || d.status === 'EXPIRED' ? 'Last sent to' : 'Organization'}
              </p>
              <p className="mt-1 font-display text-xl font-semibold">{d.organization.name}</p>
              <p className="mt-1 flex items-center gap-1.5 text-base text-ink-700">
                <ShieldIcon size={18} /> {orgTypeLabel[d.organization.type]} · {d.organization.city}
              </p>
              {d.organization.description && <p className="mt-3 line-clamp-4 text-base text-ink-700">{d.organization.description}</p>}
              <Link to={`/organizations/${d.organization.id}`} className="mt-3 inline-block font-semibold text-forest-700 underline underline-offset-4">
                View public profile
              </Link>
            </Card>
          )}

          <Card>
            <CardHeader title="Pickup" />
            {d.pickupAddress ? (
              <p className="flex gap-2 text-base">
                <PinIcon size={20} className="mt-0.5 shrink-0 text-forest-600" />
                <span>
                  {d.pickupAddress.line1}
                  {d.pickupAddress.landmark && <>, {d.pickupAddress.landmark}</>}
                  <br />
                  {d.pickupAddress.city} – {d.pickupAddress.pincode}
                </span>
              </p>
            ) : (
              <p className="text-base text-ink-500">No address chosen yet.</p>
            )}
            {d.preferredNote && <p className="mt-3 rounded-xl bg-cream-200/70 px-3 py-2 text-base text-ink-700">“{d.preferredNote}”</p>}
          </Card>

          {(d.actions.request || d.actions.cancel || d.actions.delete) && (
            <Card>
              <CardHeader title="Actions" />
              <div className="flex flex-col gap-2">
                {d.actions.request && d.status !== 'DRAFT' && (
                  <ButtonLink to={`/donor/donate/${d.id}`} size="lg">
                    Choose another NGO
                  </ButtonLink>
                )}
                {d.status === 'DRAFT' && (
                  <ButtonLink to={`/donor/donate/${d.id}?step=${d.pickupAddress ? 2 : 1}`}>Continue & send</ButtonLink>
                )}
                {d.actions.cancel && (
                  <Button variant="secondary" className="text-danger-700" onClick={() => setCancelling(true)}>
                    Cancel donation
                  </Button>
                )}
                {d.actions.delete && (
                  <Button variant="quiet" className="text-danger-700 hover:bg-danger-50 hover:text-danger-700" icon={<TrashIcon size={18} />} onClick={() => setDeleting(true)}>
                    Delete draft
                  </Button>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      <ReasonDialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        onSubmit={cancel}
        title="Cancel this donation?"
        description={
          d.actions.cancelReasonRequired
            ? `${d.organization?.name ?? 'The organization'} has already accepted it. Please tell them why you’re cancelling.`
            : d.status === 'REQUESTED'
              ? `Your request to ${d.organization?.name ?? 'the organization'} will be withdrawn.`
              : 'You can’t undo this.'
        }
        label={d.actions.cancelReasonRequired ? 'Reason' : 'Reason (optional)'}
        placeholder="e.g. I gave the items to a neighbour"
        required={d.actions.cancelReasonRequired}
        confirmLabel="Cancel donation"
        tone="danger"
      />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={remove}
        tone="danger"
        title="Delete this draft?"
        message="The draft and its items will be removed. This can’t be undone."
        confirmLabel="Delete draft"
      />
    </>
  );
}

function StatusBanner({ d, lastOrg }: { d: Detail; lastOrg?: string }) {
  const base = 'mb-6';
  switch (d.status) {
    case 'DRAFT':
      return (
        <Alert tone="info" className={base} title="This donation hasn’t been sent yet">
          Choose an organization to send it to. Drafts are saved until you send or delete them.
        </Alert>
      );
    case 'REQUESTED':
      return (
        <Alert tone="warning" className={base} title={`Waiting for ${lastOrg ?? 'the organization'} to respond`}>
          {d.expiresAt ? `They have until ${formatDateTime(d.expiresAt)} to accept or decline.` : 'They’ll reply soon.'} We’ll notify you either way.
        </Alert>
      );
    case 'ACCEPTED':
      return (
        <Alert tone="success" className={base} title={`${lastOrg ?? 'The organization'} accepted your donation 🎉`}>
          {d.requests.at(-1)?.note ? `Their note: “${d.requests.at(-1)!.note}”. ` : ''}They now have your address and phone number. Next, agree on a pickup time below.
        </Alert>
      );
    case 'SCHEDULED':
      return (
        <Alert tone="success" className={base} title={`Pickup scheduled with ${lastOrg ?? 'the organization'}`}>
          {d.scheduledStart && d.scheduledEnd ? `${fmtSlot(d.scheduledStart, d.scheduledEnd)} (India time). ` : ''}We’ll remind you a day before.
        </Alert>
      );
    case 'COLLECTED':
      return (
        <Alert tone="success" className={base} title={`${lastOrg ?? 'The organization'} collected your donation`}>
          {d.collectedAt ? `Collected ${formatDateTime(d.collectedAt)}. ` : ''}
          {d.collectedNote ? `Their note: “${d.collectedNote}”. ` : ''}We’ll let you know when it reaches people in need.
        </Alert>
      );
    case 'DISTRIBUTED':
      return null;
    case 'DISPUTED':
      return (
        <Alert tone="warning" className={base} title="A problem was reported">
          Our team is reviewing this donation. Nothing more will happen with it until the review is done.
        </Alert>
      );
    case 'REJECTED':
      return (
        <Alert tone="warning" className={base} title={`${lastOrg ?? 'The organization'} couldn’t take this donation`}>
          {d.statusReason && <>Reason: “{d.statusReason}”. </>}
          You can send it to another organization.{' '}
          <Link to={`/donor/donate/${d.id}`} className="font-semibold underline">
            Choose another NGO
          </Link>
        </Alert>
      );
    case 'EXPIRED':
      return (
        <Alert tone="warning" className={base} title={`${lastOrg ?? 'The organization'} didn’t respond in time`}>
          The request expired. You can send it to another organization.{' '}
          <Link to={`/donor/donate/${d.id}`} className="font-semibold underline">
            Choose another NGO
          </Link>
        </Alert>
      );
    case 'CANCELLED':
      return (
        <Alert tone="info" className={base} title="This donation was cancelled">
          {d.statusReason ? `Reason: “${d.statusReason}”` : 'Nothing more will happen with it.'}
        </Alert>
      );
  }
}
