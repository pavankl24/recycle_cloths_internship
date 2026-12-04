import type { ReactNode } from 'react';
import { cx } from './cx';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent';

// Text/background pairs all meet WCAG AA (≥ 4.5:1) — see docs/DESIGN.md.
const tones: Record<BadgeTone, { box: string; dot: string }> = {
  neutral: { box: 'bg-cream-200 text-ink-700 ring-cream-300', dot: 'bg-ink-500' },
  success: { box: 'bg-forest-50 text-forest-800 ring-forest-200', dot: 'bg-forest-500' },
  warning: { box: 'bg-saffron-50 text-saffron-700 ring-saffron-300', dot: 'bg-saffron-400' },
  danger: { box: 'bg-danger-50 text-danger-700 ring-danger-600/25', dot: 'bg-danger-600' },
  info: { box: 'bg-sky-50 text-sky-900 ring-sky-200', dot: 'bg-sky-600' },
  accent: { box: 'bg-terracotta-50 text-terracotta-700 ring-terracotta-100', dot: 'bg-terracotta-500' },
};

export function Badge({
  tone = 'neutral',
  dot = false,
  className,
  children,
}: {
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const t = tones[tone];
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold ring-1 ring-inset',
        t.box,
        className,
      )}
    >
      {dot && <span className={cx('size-2 rounded-full', t.dot)} aria-hidden />}
      {children}
    </span>
  );
}

export type VerificationStatus = 'pending' | 'verified' | 'rejected';

const statusMeta: Record<VerificationStatus, { tone: BadgeTone; label: string }> = {
  pending: { tone: 'warning', label: 'Pending review' },
  verified: { tone: 'success', label: 'Verified' },
  rejected: { tone: 'danger', label: 'Needs changes' },
};

/** Organization verification status with a consistent colour everywhere. */
export function StatusBadge({ status, className }: { status: VerificationStatus; className?: string }) {
  const m = statusMeta[status];
  return (
    <Badge tone={m.tone} dot className={className}>
      {m.label}
    </Badge>
  );
}
