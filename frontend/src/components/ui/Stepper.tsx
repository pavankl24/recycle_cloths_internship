import { cx } from './cx';

export interface Step {
  label: string;
  description?: string;
}

/**
 * Progress indicator for multi-step flows. Completed steps are buttons so
 * users can jump back; future steps are not clickable. On phones it collapses
 * to "Step 2 of 4" with a progress bar.
 */
export function Stepper({
  steps,
  current,
  onStepClick,
}: {
  steps: Step[];
  current: number;
  onStepClick?: (index: number) => void;
}) {
  const pct = Math.round((current / (steps.length - 1)) * 100);
  return (
    <nav aria-label="Progress">
      {/* Phone */}
      <div className="sm:hidden">
        <p className="text-base font-semibold text-forest-800">
          Step {current + 1} of {steps.length}
          <span className="font-normal text-ink-500">: {steps[current]?.label}</span>
        </p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-cream-300/70" aria-hidden>
          <div className="h-full rounded-full bg-forest-600 transition-[width] duration-300" style={{ width: `${Math.max(8, pct)}%` }} />
        </div>
      </div>

      {/* Tablet & desktop */}
      <ol className="hidden items-start sm:flex">
        {steps.map((s, i) => {
          const done = i < current;
          const active = i === current;
          const clickable = done && !!onStepClick;
          const circle = (
            <span
              className={cx(
                'grid size-10 shrink-0 place-items-center rounded-full text-base font-bold transition-colors duration-200',
                done && 'bg-forest-600 text-white',
                active && 'bg-cream-50 text-forest-800 ring-[3px] ring-forest-600',
                !done && !active && 'bg-cream-200 text-ink-500 ring-1 ring-cream-300',
              )}
            >
              {done ? (
                <svg viewBox="0 0 20 20" className="size-5" fill="currentColor" aria-hidden>
                  <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.8 3.8 6.8-6.8a1 1 0 0 1 1.4 0Z" />
                </svg>
              ) : (
                i + 1
              )}
            </span>
          );
          return (
            <li key={s.label} className="flex flex-1 items-start last:flex-none" aria-current={active ? 'step' : undefined}>
              <div className="flex flex-col items-center gap-2 text-center">
                {clickable ? (
                  <button
                    type="button"
                    onClick={() => onStepClick(i)}
                    className="rounded-full"
                    aria-label={`Go back to step ${i + 1}: ${s.label}`}
                  >
                    {circle}
                  </button>
                ) : (
                  circle
                )}
                <span className={cx('max-w-32 text-sm font-semibold leading-tight', active ? 'text-ink-900' : 'text-ink-500')}>
                  {s.label}
                </span>
              </div>
              {i < steps.length - 1 && (
                <span
                  className={cx('mx-2 mt-5 h-0.5 flex-1 rounded-full transition-colors duration-300', done ? 'bg-forest-600' : 'bg-cream-300')}
                  aria-hidden
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
