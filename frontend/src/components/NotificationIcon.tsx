import type { ComponentType } from 'react';
import { BellIcon, BoxIcon, CheckIcon, ClockIcon, HeartIcon, InboxIcon, ShieldIcon, StarIcon, XIcon } from './icons';
import { cx } from './ui';

type Tone = 'forest' | 'saffron' | 'danger' | 'sky' | 'ink';
const tones: Record<Tone, string> = {
  forest: 'bg-forest-50 text-forest-700 ring-forest-100',
  saffron: 'bg-saffron-50 text-saffron-700 ring-saffron-300/60',
  danger: 'bg-danger-50 text-danger-700 ring-danger-600/20',
  sky: 'bg-sky-50 text-sky-900 ring-sky-200',
  ink: 'bg-cream-200 text-ink-700 ring-cream-300',
};

const BY_TYPE: Record<string, { icon: ComponentType<{ size?: number }>; tone: Tone; label: string }> = {
  request_received: { icon: InboxIcon, tone: 'saffron', label: 'New request' },
  request_accepted: { icon: CheckIcon, tone: 'forest', label: 'Accepted' },
  request_rejected: { icon: XIcon, tone: 'danger', label: 'Declined' },
  slot_proposed: { icon: ClockIcon, tone: 'sky', label: 'Pickup time proposed' },
  slot_accepted: { icon: ClockIcon, tone: 'forest', label: 'Pickup confirmed' },
  slot_declined: { icon: ClockIcon, tone: 'danger', label: 'Time declined' },
  reschedule_proposed: { icon: ClockIcon, tone: 'sky', label: 'Reschedule asked' },
  rescheduled: { icon: ClockIcon, tone: 'forest', label: 'Rescheduled' },
  pickup_reminder: { icon: BellIcon, tone: 'sky', label: 'Reminder' },
  pickup_missed: { icon: ClockIcon, tone: 'danger', label: 'Pickup missed' },
  collected: { icon: BoxIcon, tone: 'forest', label: 'Collected' },
  distributed: { icon: HeartIcon, tone: 'forest', label: 'Distributed' },
  rate_us: { icon: StarIcon, tone: 'saffron', label: 'Rate us' },
  rated: { icon: StarIcon, tone: 'saffron', label: 'New rating' },
  cancelled: { icon: XIcon, tone: 'ink', label: 'Cancelled' },
  expired: { icon: ClockIcon, tone: 'ink', label: 'Expired' },
  complaint_opened: { icon: ShieldIcon, tone: 'danger', label: 'Problem reported' },
  complaint_updated: { icon: ShieldIcon, tone: 'sky', label: 'Review update' },
  donation_flagged: { icon: ShieldIcon, tone: 'saffron', label: 'Under review' },
  verification: { icon: ShieldIcon, tone: 'forest', label: 'Verification' },
  org_suspended: { icon: ShieldIcon, tone: 'danger', label: 'Suspended' },
  org_unsuspended: { icon: ShieldIcon, tone: 'forest', label: 'Reinstated' },
};
const FALLBACK = { icon: BellIcon, tone: 'ink' as Tone, label: 'Update' };

export const notificationLabel = (type: string) => (BY_TYPE[type] ?? FALLBACK).label;

/** Round icon showing what kind of notification this is (decorative; the text says it). */
export function NotificationIcon({ type, size = 'md' }: { type: string; size?: 'sm' | 'md' }) {
  const m = BY_TYPE[type] ?? FALLBACK;
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-full ring-1', tones[m.tone], size === 'sm' ? 'size-9' : 'size-11')} aria-hidden>
      <m.icon size={size === 'sm' ? 18 : 22} />
    </span>
  );
}
