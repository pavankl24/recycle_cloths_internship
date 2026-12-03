import { useState, type FormEvent, type ReactNode } from 'react';
import { formatDateTime } from '../../hooks/useMisc';
import { fmtSlot } from '../../lib/time';
import { conditionLabel, type DonationItem, type DonationStatus, type ComplaintStatus, type HistoryEntry, type RequestStatus, type SlotProposal } from '../../types';
import { Badge, Button, Modal, Textarea, Timeline, type BadgeTone, type TimelineTone } from '../ui';

/** One colour per donation status, used on every screen. */
export const donationStatusMeta: Record<DonationStatus, { tone: BadgeTone; label: string; timeline: TimelineTone }> = {
  DRAFT: { tone: 'neutral', label: 'Draft', timeline: 'neutral' },
  REQUESTED: { tone: 'warning', label: 'Waiting for NGO', timeline: 'warning' },
  ACCEPTED: { tone: 'info', label: 'Accepted', timeline: 'info' },
  SCHEDULED: { tone: 'info', label: 'Pickup scheduled', timeline: 'info' },
  COLLECTED: { tone: 'success', label: 'Collected', timeline: 'success' },
  DISTRIBUTED: { tone: 'success', label: 'Distributed', timeline: 'success' },
  DISPUTED: { tone: 'danger', label: 'Under review', timeline: 'warning' },
  REJECTED: { tone: 'danger', label: 'Declined', timeline: 'danger' },
  CANCELLED: { tone: 'neutral', label: 'Cancelled', timeline: 'neutral' },
  EXPIRED: { tone: 'accent', label: 'No response', timeline: 'danger' },
};

export function DonationStatusBadge({ status, className }: { status: DonationStatus; className?: string }) {
  const m = donationStatusMeta[status];
  return (
    <Badge tone={m.tone} dot className={className}>
      {m.label}
    </Badge>
  );
}

export const requestStatusMeta: Record<RequestStatus, { tone: BadgeTone; label: string }> = {
  pending: { tone: 'warning', label: 'New' },
  accepted: { tone: 'success', label: 'Accepted' },
  rejected: { tone: 'danger', label: 'Declined' },
  expired: { tone: 'accent', label: 'Expired' },
  cancelled: { tone: 'neutral', label: 'Cancelled by donor' },
};

export function RequestStatusBadge({ status, className }: { status: RequestStatus; className?: string }) {
  const m = requestStatusMeta[status];
  return (
    <Badge tone={m.tone} dot className={className}>
      {m.label}
    </Badge>
  );
}

/** Complaint status colours (admin queue and "My reports"). */
export const complaintStatusMeta: Record<ComplaintStatus, { tone: BadgeTone; label: string }> = {
  open: { tone: 'danger', label: 'Open' },
  in_review: { tone: 'warning', label: 'In review' },
  resolved: { tone: 'success', label: 'Resolved' },
  dismissed: { tone: 'neutral', label: 'Dismissed' },
};

export const itemCountLabel = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

/** "Clothes › Kids" style category label. */
export const categoryLabel = (i: { categoryName: string; parentName: string | null }) =>
  i.parentName ? `${i.parentName} › ${i.categoryName}` : i.categoryName;

export function ItemList({ items }: { items: DonationItem[] }) {
  return (
    <ul className="divide-y divide-cream-300/70">
      {items.map((i) => (
        <li key={i.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
          <span className="grid min-w-12 place-items-center rounded-xl bg-forest-50 px-2 py-1.5 text-lg font-bold tabular-nums text-forest-800 ring-1 ring-forest-100">
            {i.quantity}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{categoryLabel(i)}</p>
            <p className="text-base text-ink-500">
              Condition: {conditionLabel[i.condition]}
              {i.notes && <> · {i.notes}</>}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

const TITLES: Record<DonationStatus, string> = {
  DRAFT: 'Donation started (draft)',
  REQUESTED: 'Request sent',
  ACCEPTED: 'Accepted',
  SCHEDULED: 'Pickup scheduled',
  COLLECTED: 'Collected',
  DISTRIBUTED: 'Distributed to people in need',
  DISPUTED: 'Problem reported (under review)',
  REJECTED: 'Declined',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Request expired (no response in time)',
};

/** Builds timeline entries from status_history. `viewer` decides "You" vs names. */
export function DonationTimeline({
  history,
  viewer,
  requestOrgNames = [],
  slots = [],
}: {
  history: HistoryEntry[];
  viewer: 'donor' | 'ngo' | 'admin';
  /** Donor view: organization of each REQUESTED step, in order. */
  requestOrgNames?: string[];
  /** Accepted slot proposals add the agreed time (and reschedules) to the story. */
  slots?: SlotProposal[];
}) {
  let requestIndex = 0;
  const items = history.map((h) => {
    let title: ReactNode = TITLES[h.toStatus];
    if (h.toStatus === 'REQUESTED') {
      const org = requestOrgNames[requestIndex++];
      if (viewer !== 'ngo' && org) title = `${h.fromStatus === 'DRAFT' ? 'Request sent' : 'Sent to a new organization'}: ${org}`;
      if (viewer === 'ngo') title = 'Request received';
    }
    const meta =
      h.actor === 'system'
        ? 'Automatic'
        : h.actor === 'donor'
          ? viewer === 'donor'
            ? 'You'
            : 'Donor'
          : h.actor === 'ngo'
            ? viewer === 'ngo'
              ? 'Your organization'
              : (h.actorName ?? 'Organization')
            : 'Admin';
    return {
      id: h.id,
      title,
      time: h.createdAt,
      timeLabel: formatDateTime(h.createdAt),
      meta,
      body: h.reason ? `“${h.reason}”` : undefined,
      tone: donationStatusMeta[h.toStatus].timeline,
    };
  });
  // The first agreed time goes on the "Pickup scheduled" entry; each accepted
  // reschedule becomes its own entry (the status stays SCHEDULED).
  const initial = slots.find((sl) => sl.status === 'accepted' && sl.kind === 'initial');
  const withSlot = items.map((it, i) =>
    history[i]!.toStatus === 'SCHEDULED' && initial ? { ...it, title: `Pickup scheduled: ${fmtSlot(initial.slotStart, initial.slotEnd)}` } : it,
  );
  const reschedules = slots
    .filter((sl) => sl.status === 'accepted' && sl.kind === 'reschedule' && sl.respondedAt)
    .map((sl) => ({
      id: `slot-${sl.id}`,
      title: `Pickup moved to ${fmtSlot(sl.slotStart, sl.slotEnd)}`,
      time: sl.respondedAt!,
      timeLabel: formatDateTime(sl.respondedAt!),
      meta: sl.proposedRole === viewer ? 'Asked by you' : `Asked by the ${sl.proposedRole === 'donor' ? 'donor' : 'organization'}`,
      body: sl.reason ? `“${sl.reason}”` : undefined,
      tone: 'info' as const,
    }));
  const merged = [...withSlot, ...reschedules].sort((a, b) => a.time.localeCompare(b.time));
  return <Timeline items={merged} label="Donation timeline" />;
}

/**
 * Modal asking for a reason or note. `required` blocks empty submissions;
 * onSubmit may throw (the modal stays open and shows the error).
 */
export function ReasonDialog({
  open,
  onClose,
  onSubmit,
  title,
  description,
  label,
  placeholder,
  required,
  confirmLabel,
  tone = 'primary',
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (text: string) => Promise<void>;
  title: ReactNode;
  description?: ReactNode;
  label: string;
  placeholder?: string;
  required: boolean;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} description={description} size="md">
      {/* Remounted on every open (Modal unmounts closed children), so state resets. */}
      <ReasonForm onClose={onClose} onSubmit={onSubmit} label={label} placeholder={placeholder} required={required} confirmLabel={confirmLabel} tone={tone} />
    </Modal>
  );
}

function ReasonForm({
  onClose,
  onSubmit,
  label,
  placeholder,
  required,
  confirmLabel,
  tone,
}: {
  onClose: () => void;
  onSubmit: (text: string) => Promise<void>;
  label: string;
  placeholder?: string;
  required: boolean;
  confirmLabel: string;
  tone: 'primary' | 'danger';
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (required && value.length < 3) {
      setError('Please give a short reason (at least 3 characters).');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await onSubmit(value);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Textarea
        label={label}
        required={required}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(undefined);
        }}
        maxLength={500}
        showCount
        rows={3}
        error={error}
        autoFocus
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="quiet" onClick={onClose} disabled={busy}>
          Go back
        </Button>
        <Button type="submit" variant={tone === 'danger' ? 'danger' : 'primary'} loading={busy}>
          {confirmLabel}
        </Button>
      </div>
    </form>
  );
}
