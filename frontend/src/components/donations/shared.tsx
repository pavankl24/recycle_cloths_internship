import { useState, type FormEvent, type ReactNode } from 'react';
import { formatDateTime } from '../../hooks/useMisc';
import { conditionLabel, type DonationItem, type DonationStatus, type HistoryEntry, type RequestStatus } from '../../types';
import { Badge, Button, Modal, Textarea, Timeline, type BadgeTone, type TimelineTone } from '../ui';

/** One colour per donation status, used on every screen. */
export const donationStatusMeta: Record<DonationStatus, { tone: BadgeTone; label: string; timeline: TimelineTone }> = {
  DRAFT: { tone: 'neutral', label: 'Draft', timeline: 'neutral' },
  REQUESTED: { tone: 'warning', label: 'Waiting for NGO', timeline: 'warning' },
  ACCEPTED: { tone: 'success', label: 'Accepted', timeline: 'success' },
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
  REJECTED: 'Declined',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Request expired (no response in time)',
};

/** Builds timeline entries from status_history. `viewer` decides "You" vs names. */
export function DonationTimeline({
  history,
  viewer,
  requestOrgNames = [],
}: {
  history: HistoryEntry[];
  viewer: 'donor' | 'ngo';
  /** Donor view: organization of each REQUESTED step, in order. */
  requestOrgNames?: string[];
}) {
  let requestIndex = 0;
  const items = history.map((h) => {
    let title: ReactNode = TITLES[h.toStatus];
    if (h.toStatus === 'REQUESTED') {
      const org = requestOrgNames[requestIndex++];
      if (viewer === 'donor' && org) title = `${h.fromStatus === 'DRAFT' ? 'Request sent' : 'Sent to a new organization'}: ${org}`;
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
  return <Timeline items={items} label="Donation timeline" />;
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
