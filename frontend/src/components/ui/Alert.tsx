import type { ReactNode } from 'react';
import { cx } from './cx';

type Tone = 'error' | 'info' | 'success' | 'warning';

const tones: Record<Tone, string> = {
  error: 'border-danger-600 from-danger-50 text-danger-700',
  info: 'border-brand-500 from-brand-50 text-brand-800',
  success: 'border-brand-500 from-brand-50 text-brand-800',
  warning: 'border-saffron-400 from-saffron-50 text-saffron-700',
};

/** Inline message box. Errors are announced immediately (role="alert"). */
export function Alert({ tone = 'error', title, children, className }: { tone?: Tone; title?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      tabIndex={-1}
      className={cx('rounded-r-xl border-l-4 bg-gradient-to-r to-transparent px-4 py-3 text-base', tones[tone], className)}
    >
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-0.5' : undefined}>{children}</div>}
    </div>
  );
}
