import type { ReactNode } from 'react';
import { cx } from './ui';

/**
 * Small hand-built charts (SVG and CSS, no library). Every chart is a
 * <figure> with a caption, a native tooltip on each mark (<title>/title) and
 * a "Show the data" table, which is the text alternative for screen readers
 * and for print. Colours come from the design tokens and meet AA contrast
 * against the card background.
 */

export function ChartCard({
  title,
  description,
  children,
  table,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  /** Rows for the accessible data table: [label, ...values]. */
  table: { head: string[]; rows: (string | number)[][] };
  className?: string;
}) {
  return (
    <figure className={cx('break-inside-avoid rounded-2xl bg-cream-50 p-5 shadow-soft ring-1 ring-cream-300/70', className)}>
      <figcaption>
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-500">{description}</p>}
      </figcaption>
      <div className="mt-4">{children}</div>
      <details className="mt-3 text-sm print:hidden">
        <summary className="cursor-pointer font-semibold text-forest-700">Show the data</summary>
        <DataTable {...table} />
      </details>
    </figure>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-ink-500">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="py-1 pr-4 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-cream-300/60">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} className="py-1 pr-4 tabular-nums">
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const fmt = (n: number) => n.toLocaleString('en-IN');

/** Vertical columns for a time series (e.g. donations per week). */
export function ColumnChart({ points, label }: { points: { label: string; value: number }[]; label: string }) {
  const W = 640;
  const H = 220;
  const pad = { l: 36, r: 8, t: 10, b: 28 };
  const max = Math.max(1, ...points.map((p) => p.value));
  const nice = Math.ceil(max / 5) * 5 || 5;
  const bw = (W - pad.l - pad.r) / Math.max(1, points.length);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / nice);
  const every = Math.ceil(points.length / 8);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${label}: ${points.map((p) => `${p.label} ${p.value}`).join(', ')}`}>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={W - pad.r} y1={y(nice * f)} y2={y(nice * f)} className="stroke-cream-300" strokeDasharray={f ? '3 4' : undefined} />
          <text x={pad.l - 6} y={y(nice * f) + 4} textAnchor="end" className="fill-ink-500 text-[11px]">
            {fmt(Math.round(nice * f))}
          </text>
        </g>
      ))}
      {points.map((p, i) => {
        const x = pad.l + i * bw + bw * 0.15;
        const h = H - pad.b - y(p.value);
        return (
          <g key={p.label}>
            <rect x={x} y={y(p.value)} width={bw * 0.7} height={Math.max(0, h)} rx={3} className="fill-forest-600 transition-opacity hover:opacity-80">
              <title>{`${p.label}: ${fmt(p.value)}`}</title>
            </rect>
            {i % every === 0 && (
              <text x={x + bw * 0.35} y={H - 8} textAnchor="middle" className="fill-ink-500 text-[11px]">
                {p.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Horizontal bars (categories, cities, ratings). */
export function HBarChart({
  rows,
  tone = 'forest',
  suffix = '',
}: {
  rows: { label: string; value: number; detail?: string }[];
  tone?: 'forest' | 'terracotta' | 'saffron';
  suffix?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const bar = { forest: 'bg-forest-600', terracotta: 'bg-terracotta-500', saffron: 'bg-saffron-400' }[tone];
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${fmt(r.value)}${suffix}${r.detail ? ` (${r.detail})` : ''}`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium text-ink-900">{r.label}</span>
            <span className="shrink-0 tabular-nums text-ink-700">
              {fmt(r.value)}
              {suffix}
              {r.detail && <span className="text-ink-500"> · {r.detail}</span>}
            </span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-cream-200" aria-hidden>
            <div className={cx('h-full rounded-full print:[print-color-adjust:exact]', bar)} style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const STAGE_LABEL = { requested: 'Requested', accepted: 'Accepted', scheduled: 'Scheduled', collected: 'Collected', distributed: 'Distributed' } as const;
const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

/** Funnel: each stage as a centred bar, with the drop-off from the previous stage. */
export function Funnel({ stages }: { stages: { stage: keyof typeof STAGE_LABEL; count: number; ofTotal: number | null; dropOff: number | null }[] }) {
  const top = Math.max(1, stages[0]?.count ?? 1);
  return (
    <ol className="space-y-2">
      {stages.map((s, i) => (
        <li key={s.stage}>
          {i > 0 && s.dropOff !== null && (
            <p className="my-0.5 text-center text-xs font-semibold text-terracotta-700">↓ {pct(s.dropOff)} drop-off</p>
          )}
          <div className="flex items-center gap-3">
            <span className="w-24 shrink-0 text-sm font-medium">{STAGE_LABEL[s.stage]}</span>
            <div className="relative h-8 flex-1">
              <div
                className="mx-auto h-full rounded-lg bg-forest-600 print:[print-color-adjust:exact]"
                style={{ width: `${Math.max(2, (s.count / top) * 100)}%`, opacity: 1 - i * 0.12 }}
                title={`${STAGE_LABEL[s.stage]}: ${fmt(s.count)} (${pct(s.ofTotal)} of requested)`}
              />
            </div>
            <span className="w-24 shrink-0 text-right text-sm tabular-nums">
              {fmt(s.count)} <span className="text-ink-500">({pct(s.ofTotal)})</span>
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
