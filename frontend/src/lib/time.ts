/**
 * Times are stored in UTC by the API and always shown in India time (IST,
 * UTC+05:30, no daylight saving), whatever the device's time zone.
 */
const TZ = 'Asia/Kolkata';
const IST_MS = 330 * 60_000;

export const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });
export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ });
/** "Sat 7 Dec, 10:00 am – 12:00 pm" */
export const fmtSlot = (start: string, end: string) => `${fmtDay(start)}, ${fmtTime(start)} – ${fmtTime(end)}`;
export const fmtDateIst = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ });

/** Today's date in India as YYYY-MM-DD (for <input type="date">). */
export const istToday = (addDays = 0) => {
  const d = new Date(Date.now() + IST_MS);
  d.setUTCDate(d.getUTCDate() + addDays);
  return d.toISOString().slice(0, 10);
};

/** "2026-12-08" + 10.5 (hours, IST) → ISO string with +05:30 offset. */
export const istIso = (date: string, hour: number) => {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+05:30`;
};

/** Same rules as the server (shown before submitting). */
export function slotProblem(startIso: string, endIso: string): string | null {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  const now = Date.now();
  if (start - now < 2 * 3_600_000) return 'Pick a time at least 2 hours from now.';
  if (start > now + 14 * 86_400_000) return 'Pick a date within the next 14 days.';
  const mins = (end - start) / 60_000;
  if (mins < 60 || mins > 240) return 'A pickup window must be 1 to 4 hours long.';
  return null;
}

/** Downloads an .ics calendar file for a pickup (generated in the browser). */
export function downloadIcs(opts: { id: string; title: string; start: string; end: string; location?: string; description?: string }) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  // RFC 5545 text escaping.
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Donate & Reuse//Pickup//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${opts.id}@donate-reuse`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(opts.start)}`,
    `DTEND:${stamp(opts.end)}`,
    `SUMMARY:${esc(opts.title)}`,
    ...(opts.location ? [`LOCATION:${esc(opts.location)}`] : []),
    ...(opts.description ? [`DESCRIPTION:${esc(opts.description)}`] : []),
    'BEGIN:VALARM',
    'TRIGGER:-PT1H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(opts.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  saveBlob(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' }), 'pickup.ics');
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
