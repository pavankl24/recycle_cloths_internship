import { useState } from 'react';
import { Link } from 'react-router';
import { ReasonDialog, itemCountLabel } from '../../components/donations/shared';
import { CheckIcon, ClockIcon, PhoneIcon, PinIcon } from '../../components/icons';
import { EmptyQueueArt } from '../../components/illustrations';
import { PageHeader } from '../../components/PageHeader';
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, SkeletonCard, cx, useToast } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { formatPhone, useDocumentTitle } from '../../hooks/useMisc';
import { api, ApiError } from '../../lib/api';
import { fmtDay, fmtSlot, fmtTime, istToday } from '../../lib/time';
import type { PickupRow } from '../../types';
import { DistributedDialog } from './RequestDetail';

const istDayOf = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** Today's and upcoming pickups, plus collected donations waiting to be distributed. */
export function Pickups() {
  useDocumentTitle('Pickups');
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<{ pickups: PickupRow[] }>('/ngo/pickups');
  const [dialog, setDialog] = useState<{ kind: 'collected' | 'distributed'; p: PickupRow } | null>(null);
  const all = data?.pickups ?? [];
  const today = istToday();
  const scheduled = all.filter((p) => p.status === 'SCHEDULED');
  const overdue = scheduled.filter((p) => p.overdue);
  const todays = scheduled.filter((p) => !p.overdue && istDayOf(p.scheduledStart) === today);
  const upcoming = scheduled.filter((p) => !p.overdue && istDayOf(p.scheduledStart) > today);
  const collected = all.filter((p) => p.status === 'COLLECTED');

  /** Throws a readable error so the dialog stays open and shows it. */
  async function update(p: PickupRow, kind: 'collected' | 'distributed', body: Record<string, unknown>) {
    try {
      await api(`/ngo/donations/${p.donationId}/${kind}`, { method: 'POST', body });
      toast.success(`${p.donorName.split(' ')[0]}’s donation marked as ${kind}.`);
      await reload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        toast.error(err.message);
        await reload();
        return;
      }
      throw new Error(err instanceof ApiError ? (Object.values(err.fieldErrors)[0] ?? err.message) : 'Could not update.');
    }
  }

  const section = (title: string, rows: PickupRow[], tone?: 'danger') =>
    rows.length > 0 && (
      <section className="mb-8">
        <h2 className={cx('mb-3 font-display text-2xl font-semibold', tone === 'danger' && 'text-danger-700')}>
          {title} <span className="text-lg text-ink-500">({rows.length})</span>
        </h2>
        <ul className="grid gap-4 md:grid-cols-2">
          {rows.map((p) => (
            <li key={p.donationId}>
              <Card className={cx('flex h-full flex-col', p.overdue && 'ring-2 ring-danger-600/40')}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {p.status === 'SCHEDULED' ? (
                    <Badge tone={p.overdue ? 'danger' : 'info'} dot>
                      <ClockIcon size={15} /> {istDayOf(p.scheduledStart) === today ? `Today ${fmtTime(p.scheduledStart)} – ${fmtTime(p.scheduledEnd)}` : fmtSlot(p.scheduledStart, p.scheduledEnd)}
                    </Badge>
                  ) : (
                    <Badge tone="success" dot>
                      Collected {p.collectedAt ? fmtDay(p.collectedAt) : ''}
                    </Badge>
                  )}
                </div>
                <h3 className="mt-2 text-lg font-semibold">
                  <Link to={`/ngo/requests/${p.donationId}`} className="underline-offset-4 hover:underline">
                    {p.donorName} · {itemCountLabel(p.itemCount)}
                  </Link>
                </h3>
                <p className="text-base text-ink-700">{p.categories.join(', ')}</p>
                {p.address && (
                  <p className="mt-2 flex gap-2 text-base">
                    <PinIcon size={18} className="mt-0.5 shrink-0 text-forest-600" />
                    <span>
                      {p.address.line1}
                      {p.address.landmark && `, ${p.address.landmark}`}, {p.address.city} {p.address.pincode}
                    </span>
                  </p>
                )}
                {p.phone && (
                  <a href={`tel:${p.phone}`} className="mt-1 inline-flex items-center gap-2 font-semibold text-forest-700 underline underline-offset-4">
                    <PhoneIcon size={16} /> {formatPhone(p.phone)}
                  </a>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  <Button size="sm" icon={<CheckIcon size={18} />} onClick={() => setDialog({ kind: p.status === 'SCHEDULED' ? 'collected' : 'distributed', p })}>
                    {p.status === 'SCHEDULED' ? 'Mark collected' : 'Mark distributed'}
                  </Button>
                  <ButtonLink size="sm" variant="ghost" to={`/ngo/requests/${p.donationId}`}>
                    Details
                  </ButtonLink>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <>
      <PageHeader title="Pickups" description="Today’s and upcoming pickups, sorted by time (India time)." />
      {error ? (
        <Alert>{error.message}</Alert>
      ) : loading && !data ? (
        <div className="grid gap-4 md:grid-cols-2">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
        </div>
      ) : all.length === 0 ? (
        <EmptyState
          illustration={<EmptyQueueArt />}
          title="No pickups scheduled"
          description="When you and a donor agree on a pickup time, it appears here."
          action={<ButtonLink to="/ngo/requests">See requests</ButtonLink>}
        />
      ) : (
        <>
          {section('Overdue: slot has passed', overdue, 'danger')}
          {section('Today', todays)}
          {section('Upcoming', upcoming)}
          {section('Collected, waiting to be distributed', collected)}
        </>
      )}
      <ReasonDialog
        open={dialog?.kind === 'collected'}
        onClose={() => setDialog(null)}
        onSubmit={(t) => update(dialog!.p, 'collected', { note: t || null })}
        title="Mark as collected?"
        description={dialog ? `Confirm you picked up the items from ${dialog.p.donorName}.` : undefined}
        label="Note for the donor (optional)"
        placeholder="e.g. Collected 3 bags. Thank you!"
        required={false}
        confirmLabel="Mark collected"
      />
      <DistributedDialog
        open={dialog?.kind === 'distributed'}
        onClose={() => setDialog(null)}
        onSubmit={(note, helped) => update(dialog!.p, 'distributed', { note: note || null, beneficiariesHelped: helped })}
      />
    </>
  );
}
