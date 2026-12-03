/**
 * CSV building (RFC 4180) with spreadsheet formula-injection protection:
 * a text cell starting with = + - @ (or a tab / carriage return) is prefixed
 * with a single quote, so Excel / Sheets show it as text instead of running it.
 */

export type CsvValue = string | number | boolean | Date | null | undefined;

const DANGEROUS = /^[=+\-@\t\r]/;

export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (DANGEROUS.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export const csvRow = (values: CsvValue[]) => values.map(csvCell).join(',');

/** Header + rows, CRLF line endings, with a BOM so Excel opens UTF-8 (₹, names) correctly. */
export function toCsv(header: string[], rows: CsvValue[][]): string {
  return '﻿' + [csvRow(header), ...rows.map(csvRow)].join('\r\n') + '\r\n';
}

/**
 * Streams CSV in chunks (for large admin reports). `pages` yields arrays of rows.
 */
export function csvStream(header: string[], pages: AsyncIterable<CsvValue[][]>): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const it = pages[Symbol.asyncIterator]();
  let started = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!started) {
        started = true;
        controller.enqueue(enc.encode('﻿' + csvRow(header) + '\r\n'));
        return;
      }
      const next = await it.next();
      if (next.done) {
        controller.close();
        return;
      }
      if (next.value.length) controller.enqueue(enc.encode(next.value.map(csvRow).join('\r\n') + '\r\n'));
    },
    // Client went away: let the generator run its `finally` (closes its connection).
    async cancel() {
      await it.return?.(undefined);
    },
  });
}

/** India-time timestamp for CSV cells ("2026-12-08 10:00"). */
export const istStamp = (iso: string | null) =>
  iso
    ? new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 16).replace('T', ' ')
    : '';
