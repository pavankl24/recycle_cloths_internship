/**
 * Pickup slot rules, checked on the server for every proposal:
 *  - starts at least 2 hours from now, and within the next 14 days;
 *  - lasts 1 to 4 hours;
 *  - starts between 08:00 and 20:00 India time (IST, UTC+05:30, no DST)
 *    and ends on the same IST calendar day.
 * Times are stored in UTC; only the rules look at IST wall-clock time.
 */

export const SLOT_RULES = {
  minLeadMinutes: 120,
  maxAheadDays: 14,
  minMinutes: 60,
  maxMinutes: 240,
  earliestStartMinute: 8 * 60,
  latestStartMinute: 20 * 60,
} as const;

const IST_OFFSET_MS = 330 * 60_000;
const ist = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS);
const istDay = (d: Date) => ist(d).toISOString().slice(0, 10);
const istMinuteOfDay = (d: Date) => {
  const x = ist(d);
  return x.getUTCHours() * 60 + x.getUTCMinutes();
};

export interface SlotIssue {
  field: 'slotStart' | 'slotEnd';
  message: string;
}

export function validateSlot(start: Date, end: Date, now: Date = new Date()): SlotIssue[] {
  const issues: SlotIssue[] = [];
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return [{ field: 'slotStart', message: 'Enter a valid date and time.' }];
  }
  const lead = (start.getTime() - now.getTime()) / 60_000;
  if (lead < SLOT_RULES.minLeadMinutes) {
    issues.push({ field: 'slotStart', message: 'Pick a time at least 2 hours from now.' });
  } else if (start.getTime() > now.getTime() + SLOT_RULES.maxAheadDays * 86_400_000) {
    issues.push({ field: 'slotStart', message: 'Pick a date within the next 14 days.' });
  }
  const startMinute = istMinuteOfDay(start);
  if (startMinute < SLOT_RULES.earliestStartMinute || startMinute > SLOT_RULES.latestStartMinute) {
    issues.push({ field: 'slotStart', message: 'Pickups start between 8:00 am and 8:00 pm (India time).' });
  }
  const minutes = (end.getTime() - start.getTime()) / 60_000;
  if (minutes < SLOT_RULES.minMinutes || minutes > SLOT_RULES.maxMinutes) {
    issues.push({ field: 'slotEnd', message: 'A pickup window must be 1 to 4 hours long.' });
  } else if (istDay(end) !== istDay(start)) {
    issues.push({ field: 'slotEnd', message: 'The pickup window must end on the same day it starts.' });
  }
  return issues;
}
