/**
 * Notification types and their message templates, one place for all wording.
 * A template exists per recipient role; a type with no template for a role
 * never notifies that role.
 */

export const EVENT_TYPES = [
  'request_received',
  'request_accepted',
  'request_rejected',
  'slot_proposed',
  'slot_accepted',
  'slot_declined',
  'reschedule_proposed',
  'rescheduled',
  'pickup_reminder',
  'pickup_missed',
  'collected',
  'distributed',
  'rate_us',
  'rated',
  'cancelled',
  'expired',
  'complaint_opened',
  'complaint_updated',
  'donation_flagged',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Types used for notifications that are not about one donation. */
export type AccountEventType = 'verification' | 'org_suspended' | 'org_unsuspended' | 'general';

export type Recipient = 'donor' | 'ngo';

export interface DonationContext {
  id: string;
  donorUserId: string;
  donorFirstName: string;
  orgUserId: string | null;
  orgName: string | null;
  itemCount: number;
  city: string | null;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  expiresAt: Date | null;
  beneficiariesHelped: number | null;
}

export interface EventData {
  reason?: string | null;
  note?: string | null;
  slot?: { start: Date; end: Date };
  /** Who did it, for cancellations and complaints. */
  by?: Recipient | 'admin';
  /** Previous status, e.g. to tell "declined" from "cancelled the pickup". */
  from?: string;
  score?: number;
  /** Free text for complaint updates. */
  text?: string;
}

const TZ = 'Asia/Kolkata';
/** "Sat 7 Dec, 10:00 am – 12:00 pm" in India time. */
export function formatSlot(start: Date, end: Date): string {
  const day = start.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });
  const t = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ });
  return `${day}, ${t(start)} – ${t(end)}`;
}
export const formatDay = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: TZ });

const sentence = (s: string) => `${s.trim().replace(/[.\s]+$/, '')}.`;
const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;
const org = (c: DonationContext) => c.orgName ?? 'The organization';
const slotOf = (c: DonationContext, d: EventData) =>
  d.slot ? formatSlot(d.slot.start, d.slot.end) : c.scheduledStart && c.scheduledEnd ? formatSlot(c.scheduledStart, c.scheduledEnd) : 'the agreed time';
const quote = (label: string, s?: string | null) => (s ? ` ${label}: “${s.trim()}”` : '');

type Template = (c: DonationContext, d: EventData) => string;

export const TEMPLATES: Record<EventType, Partial<Record<Recipient, Template>>> = {
  request_received: {
    ngo: (c) =>
      `New donation request from ${c.donorFirstName}: ${items(c.itemCount)} for pickup in ${c.city ?? 'your city'}.${
        c.expiresAt ? ` Please respond by ${formatDay(c.expiresAt)}.` : ''
      }`,
  },
  request_accepted: {
    donor: (c, d) => `${org(c)} accepted your donation request.${quote('Their note', d.note)} Next, agree on a pickup time.`,
  },
  request_rejected: {
    donor: (c, d) => `${org(c)} can’t take your donation. Reason: ${sentence(d.reason ?? 'not given')} You can choose another organization.`,
  },
  slot_proposed: {
    donor: (c, d) => `${org(c)} proposed a pickup time: ${slotOf(c, d)}. Please accept or suggest another time.`,
    ngo: (c, d) => `${c.donorFirstName} proposed a pickup time: ${slotOf(c, d)}. Please accept or suggest another time.`,
  },
  slot_accepted: {
    donor: (c, d) => `Pickup confirmed for ${slotOf(c, d)}. ${org(c)} will collect your items.`,
    ngo: (c, d) => `Pickup confirmed with ${c.donorFirstName} for ${slotOf(c, d)}.`,
  },
  slot_declined: {
    donor: (c, d) => `${org(c)} can’t make ${slotOf(c, d)}.${quote('Reason', d.reason)} Please propose another time.`,
    ngo: (c, d) => `${c.donorFirstName} can’t make ${slotOf(c, d)}.${quote('Reason', d.reason)} Please propose another time.`,
  },
  reschedule_proposed: {
    donor: (c, d) => `${org(c)} asked to move the pickup to ${slotOf(c, d)}.${quote('Reason', d.reason)}`,
    ngo: (c, d) => `${c.donorFirstName} asked to move the pickup to ${slotOf(c, d)}.${quote('Reason', d.reason)}`,
  },
  rescheduled: {
    donor: (c, d) => `Pickup moved to ${slotOf(c, d)}.`,
    ngo: (c, d) => `Pickup with ${c.donorFirstName} moved to ${slotOf(c, d)}.`,
  },
  pickup_reminder: {
    donor: (c, d) => `Reminder: ${org(c)} is collecting your donation ${slotOf(c, d)}.`,
    ngo: (c, d) => `Reminder: pickup from ${c.donorFirstName} in ${c.city ?? 'your city'}, ${slotOf(c, d)}.`,
  },
  pickup_missed: {
    donor: (c, d) =>
      `The pickup slot (${slotOf(c, d)}) has passed and ${org(c)} hasn’t marked your donation as collected. If they didn’t come, you can reschedule or cancel.`,
    ngo: (c, d) =>
      `The pickup from ${c.donorFirstName} (${slotOf(c, d)}) has passed. Please mark it as collected, or reschedule it with the donor.`,
  },
  collected: {
    donor: (c, d) => `${org(c)} collected your donation. Thank you!${quote('Their note', d.note)}`,
  },
  distributed: {
    donor: (c) =>
      `Your donation has reached people in need${
        c.beneficiariesHelped ? `: ${c.beneficiariesHelped} ${c.beneficiariesHelped === 1 ? 'person' : 'people'} helped` : ''
      }. Thank you for giving! Tell us how it went.`,
  },
  rate_us: {
    donor: (c) => `How did your donation with ${org(c)} go? Please take a moment to rate it.`,
  },
  rated: {
    ngo: (c, d) => `${c.donorFirstName} rated their donation ${d.score}★.`,
  },
  cancelled: {
    donor: (c, d) =>
      d.by === 'admin'
        ? `Your donation was cancelled after a review.${quote('Note', d.reason)}`
        : `${org(c)} had to cancel the pickup. Reason: ${sentence(d.reason ?? 'not given')} You can choose another organization.`,
    ngo: (c, d) =>
      d.by === 'admin'
        ? `The donation from ${c.donorFirstName} was cancelled after a review.${quote('Note', d.reason)}`
        : `${c.donorFirstName} cancelled ${d.from === 'REQUESTED' ? 'their donation request' : 'the donation you accepted'}.${
            d.reason ? ` Reason: ${sentence(d.reason)}` : ''
          }`,
  },
  expired: {
    donor: (c) => `${org(c)} didn’t respond in time, so your donation request expired. You can choose another organization.`,
    ngo: (c) => `A donation request from ${c.donorFirstName} expired because it wasn’t answered in time.`,
  },
  complaint_opened: {
    donor: (_c, d) =>
      d.by === 'donor'
        ? 'We received your report. Our team will review it and get back to you.'
        : 'The organization reported a problem with your donation. Our team is reviewing it.',
    ngo: (c, d) =>
      d.by === 'ngo'
        ? 'We received your report. Our team will review it and get back to you.'
        : `${c.donorFirstName} reported a problem with this donation. Our team is reviewing it.`,
  },
  complaint_updated: {
    donor: (_c, d) => d.text ?? 'There’s an update on a reported problem.',
    ngo: (_c, d) => d.text ?? 'There’s an update on a reported problem.',
  },
  donation_flagged: {
    donor: () => 'Our team is reviewing the organization handling your donation. We’ll let you know if anything changes.',
  },
};
