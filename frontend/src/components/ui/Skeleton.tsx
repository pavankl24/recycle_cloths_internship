import { cx } from './cx';

/** Shimmering placeholder shown while content loads (instead of spinners). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        'block animate-shimmer rounded-lg bg-[length:200%_100%]',
        'bg-[linear-gradient(90deg,var(--color-cream-200)_25%,var(--color-cream-100)_50%,var(--color-cream-200)_75%)]',
        className,
      )}
    />
  );
}

/** A ready-made card-shaped skeleton; `label` is announced to screen readers. */
export function SkeletonCard({ lines = 3, label = 'Loading…' }: { lines?: number; label?: string }) {
  return (
    <div className="rounded-2xl bg-cream-50 p-5 ring-1 ring-cream-300/70" role="status" aria-label={label}>
      <Skeleton className="h-6 w-2/5" />
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className={cx('h-4', i === lines - 1 ? 'w-3/5' : 'w-full')} />
        ))}
      </div>
    </div>
  );
}

/** Full-page placeholder used while the session is being restored. */
export function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-8" role="status" aria-label="Loading your page">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-5 w-96 max-w-full" />
      <div className="grid gap-4 sm:grid-cols-2">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </div>
  );
}
