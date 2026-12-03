import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { DonationTimeline, ItemList, ReasonDialog, RequestStatusBadge, itemCountLabel } from '../../components/donations/shared';
import { ArrowLeftIcon, CheckIcon, ClockIcon, PhoneIcon, PinIcon, XIcon } from '../../components/icons';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Button, Card, CardHeader, PageSkeleton, useToast } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { formatDateTime, formatPhone, useDocumentTitle } from '../../hooks/useMisc';
import { api, ApiError } from '../../lib/api';
import type { NgoRequestDetail } from '../../types';

export function RequestDetail() {
  useDocumentTitle('Donation request');
  const { id } = useParams();
  const toast = useToast();
  const { data, loading, error, setData, reload } = useFetch<{ request: NgoRequestDetail }>(`/ngo/requests/${id}`);
  const [dialog, setDialog] = useState<'accept' | 'reject' | null>(null);

  if (loading && !data) return <PageSkeleton />;
  if (error || !data) {
    return (
      <Alert title={error?.status === 404 ? 'Request not found' : 'We couldn’t load this request.'}>
        {error?.message} <Link to="/ngo/requests" className="font-semibold underline">Back to requests</Link>
      </Alert>
    );
  }
  const r = data.request;
  const pending = r.requestStatus === 'pending';

  async function respond(kind: 'accept' | 'reject', text: string) {
    try {
      const res = await api<{ request: NgoRequestDetail }>(`/ngo/requests/${r.donationId}/${kind}`, {
        method: 'POST',
        body: kind === 'accept' ? { note: text || null } : { reason: text },
      });
      setData(res);
      if (kind === 'accept') toast.success(`Accepted. ${r.donorFirstName}’s address and phone number are now shown below.`);
      else toast.success('Request declined. The donor has been told and can choose another organization.');
    } catch (err) {
      // Someone else on the team answered first, or the donor cancelled: show the latest state.
      if (err instanceof ApiError && err.status === 409) {
        toast.error(err.message);
        await reload();
        return;
      }
      throw new Error(err instanceof ApiError ? (err.fieldErrors.reason ?? err.fieldErrors.note ?? err.message) : 'Something went wrong.');
    }
  }

  return (
    <>
      <Link to="/ngo/requests" className="mb-4 inline-flex items-center gap-1.5 font-semibold text-forest-700 hover:text-forest-900">
        <ArrowLeftIcon size={18} /> All requests
      </Link>
      <PageHeader
        title={`${r.donorFirstName} · ${itemCountLabel(r.itemCount)}`}
        description={`Received ${formatDateTime(r.requestedAt)}`}
        actions={<RequestStatusBadge status={r.requestStatus} className="self-start text-base" />}
      />

      {pending && r.expiresAt && (
        <Alert tone="warning" className="mb-6" title="Waiting for your answer">
          <span className="inline-flex items-center gap-1.5">
            <ClockIcon size={18} /> Please accept or decline by {formatDateTime(r.expiresAt)}, or the request expires.
          </span>
        </Alert>
      )}
      {r.requestStatus === 'cancelled' && <Alert tone="info" className="mb-6" title="The donor cancelled this request." />}
      {r.requestStatus === 'expired' && <Alert tone="info" className="mb-6" title="This request expired before it was answered." />}

      <div className="grid gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Items" description={r.categories.join(', ')} />
            <ItemList items={r.items} />
            {r.preferredNote && (
              <div className="mt-4 border-t border-cream-300/70 pt-4">
                <p className="text-sm font-semibold uppercase tracking-wide text-ink-500">Note from the donor</p>
                <p className="mt-1 text-base text-ink-700">“{r.preferredNote}”</p>
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Timeline" />
            <DonationTimeline history={r.history} viewer="ngo" />
          </Card>
        </div>

        <div className="space-y-5">
          <Card tone={r.contact ? 'forest' : 'default'}>
            <CardHeader title="Pickup" />
            {r.contact ? (
              <div className="space-y-3 text-base">
                <p className="font-semibold">{r.contact.donorName}</p>
                {r.contact.address && (
                  <p className="flex gap-2">
                    <PinIcon size={20} className="mt-0.5 shrink-0 text-forest-600" />
                    <span>
                      {r.contact.address.line1}
                      {r.contact.address.landmark && <>, {r.contact.address.landmark}</>}
                      <br />
                      {r.contact.address.city} – {r.contact.address.pincode}
                    </span>
                  </p>
                )}
                {r.contact.phone && (
                  <a href={`tel:${r.contact.phone}`} className="inline-flex items-center gap-2 font-semibold text-forest-700 underline underline-offset-4">
                    <PhoneIcon size={18} /> {formatPhone(r.contact.phone)}
                  </a>
                )}
              </div>
            ) : (
              <>
                {r.area && (
                  <p className="flex items-center gap-2 text-base">
                    <PinIcon size={20} className="text-forest-600" /> {r.area.city}, {r.area.pincode}
                  </p>
                )}
                <p className="mt-2 text-sm text-ink-500">
                  {pending ? 'The full address and phone number are shared once you accept.' : 'Contact details are only shown for accepted donations.'}
                </p>
              </>
            )}
          </Card>

          {r.responseNote && (
            <Card>
              <p className="text-sm font-semibold uppercase tracking-wide text-ink-500">Your note to the donor</p>
              <p className="mt-1 text-base text-ink-700">“{r.responseNote}”</p>
            </Card>
          )}
          {r.rejectionReason && (
            <Card>
              <p className="text-sm font-semibold uppercase tracking-wide text-ink-500">Reason you gave</p>
              <p className="mt-1 text-base text-ink-700">“{r.rejectionReason}”</p>
            </Card>
          )}

          {pending && (
            <Card>
              <CardHeader title="Your answer" />
              <div className="flex flex-col gap-2">
                <Button size="lg" icon={<CheckIcon size={20} />} onClick={() => setDialog('accept')}>
                  Accept donation
                </Button>
                <Button variant="secondary" className="text-danger-700" icon={<XIcon size={20} />} onClick={() => setDialog('reject')}>
                  Decline
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>

      <ReasonDialog
        open={dialog === 'accept'}
        onClose={() => setDialog(null)}
        onSubmit={(t) => respond('accept', t)}
        title={`Accept ${r.donorFirstName}’s donation?`}
        description="You’ll see their full address and phone number to arrange the pickup."
        label="Note for the donor (optional)"
        placeholder="e.g. Thank you! We’ll call you to fix a pickup time."
        required={false}
        confirmLabel="Accept donation"
      />
      <ReasonDialog
        open={dialog === 'reject'}
        onClose={() => setDialog(null)}
        onSubmit={(t) => respond('reject', t)}
        title="Decline this request?"
        description="The donor will see your reason and can choose another organization."
        label="Reason"
        placeholder="e.g. We can’t store furniture this month."
        required
        confirmLabel="Decline request"
        tone="danger"
      />
    </>
  );
}
