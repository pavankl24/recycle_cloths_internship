import type { ReactNode } from 'react';
import { cx } from './cx';

/** Friendly "nothing here yet" block: illustration, short copy and one clear action. */
export function EmptyState({
  illustration,
  title,
  description,
  action,
  className,
}: {
  illustration?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'flex flex-col items-center rounded-3xl border-2 border-dashed border-cream-300 bg-cream-50/70 px-6 py-10 text-center sm:py-14',
        className,
      )}
    >
      {illustration && <div className="mb-5 w-full max-w-60">{illustration}</div>}
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      {description && <p className="mt-2 max-w-md text-base text-ink-500">{description}</p>}
      {action && <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}
