import { cx } from './ui';

/** Brand mark: a heart rising out of an open box, plus the wordmark. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cx('size-10 shrink-0', className)} aria-hidden>
      <rect width="40" height="40" rx="12" fill="#175643" />
      <path d="M9 21h22l-2 11a2 2 0 0 1-2 1.6H13a2 2 0 0 1-2-1.6Z" fill="#e3b77b" stroke="#fffdf8" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9 21 6.5 16.5 15 15M31 21l2.5-4.5L25 15" fill="none" stroke="#fffdf8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 19s-6-3.4-6-7.6a3.3 3.3 0 0 1 6-1.8 3.3 3.3 0 0 1 6 1.8c0 4.2-6 7.6-6 7.6Z" fill="#d0683f" stroke="#fffdf8" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cx('flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className={cx('font-display text-xl font-semibold leading-none tracking-tight text-forest-800', compact && 'sr-only sm:not-sr-only')}>
        Donate <span className="text-terracotta-600">&amp;</span> Reuse
      </span>
    </span>
  );
}
