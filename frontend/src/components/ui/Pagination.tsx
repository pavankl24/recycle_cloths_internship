import { cx } from './cx';

/** Page numbers to show: first, last, current ±1, with gaps as null. */
function pageWindow(page: number, total: number): (number | null)[] {
  const set = new Set([1, total, page - 1, page, page + 1].filter((p) => p >= 1 && p <= total));
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1]! > 1) out.push(null);
    out.push(p);
  });
  return out;
}

const btn =
  'grid min-h-11 min-w-11 place-items-center rounded-xl px-3 text-base font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40';

export function Pagination({
  page,
  totalPages,
  onChange,
  label = 'Pagination',
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  label?: string;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={label} className="flex items-center justify-between gap-2 sm:justify-center">
      <button
        type="button"
        className={cx(btn, 'text-forest-800 hover:bg-forest-50')}
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        aria-label="Previous page"
      >
        <span aria-hidden>←</span>
        <span className="sr-only sm:not-sr-only sm:ml-1">Previous</span>
      </button>

      <p className="text-base text-ink-700 sm:hidden">
        Page {page} of {totalPages}
      </p>
      <ul className="hidden items-center gap-1 sm:flex">
        {pageWindow(page, totalPages).map((p, i) =>
          p === null ? (
            <li key={`gap-${i}`} className="px-1 text-ink-500" aria-hidden>
              …
            </li>
          ) : (
            <li key={p}>
              <button
                type="button"
                onClick={() => onChange(p)}
                aria-current={p === page ? 'page' : undefined}
                aria-label={`Page ${p}`}
                className={cx(btn, p === page ? 'bg-forest-700 text-white' : 'text-ink-700 hover:bg-cream-200')}
              >
                {p}
              </button>
            </li>
          ),
        )}
      </ul>

      <button
        type="button"
        className={cx(btn, 'text-forest-800 hover:bg-forest-50')}
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages}
        aria-label="Next page"
      >
        <span className="sr-only sm:not-sr-only sm:mr-1">Next</span>
        <span aria-hidden>→</span>
      </button>
    </nav>
  );
}
