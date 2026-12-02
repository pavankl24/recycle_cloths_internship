import type { ReactNode } from 'react';
import { cx } from './cx';

type Tone = 'error' | 'info' | 'success' | 'warning';

const tones: Record<Tone, string> = {
  error: 'bg-danger-50 text-danger-700 ring-danger-600/20',
  info: 'bg-forest-50 text-forest-800 ring-forest-200',
  success: 'bg-forest-50 text-forest-800 ring-forest-200',
  warning: 'bg-saffron-50 text-saffron-700 ring-saffron-300',
};

/** Inline message box. Errors are announced immediately (role="alert"). */
export function Alert({ tone = 'error', title, children, className }: { tone?: Tone; title?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      tabIndex={-1}
      className={cx('rounded-2xl px-4 py-3 text-base ring-1 ring-inset', tones[tone], className)}
    >
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-0.5' : undefined}>{children}</div>}
    </div>
  );
}
