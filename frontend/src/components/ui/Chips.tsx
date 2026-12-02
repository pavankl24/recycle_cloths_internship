import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './cx';

export interface ChipOption {
  value: string;
  label: string;
}

/** Multi-select as large toggle chips (real checkboxes underneath, so keyboard & screen readers just work). */
export function ChoiceChips({
  legend,
  hint,
  options,
  value,
  onChange,
  error,
}: {
  legend: ReactNode;
  hint?: ReactNode;
  options: ChipOption[];
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}) {
  const id = useId();
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <fieldset aria-describedby={error ? `${id}-err` : undefined} className="min-w-0">
      {legend && <legend className="mb-2 text-base font-semibold text-ink-900">{legend}</legend>}
      {hint && <p className="-mt-1 mb-2 text-sm text-ink-500">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const checked = value.includes(o.value);
          return (
            <label
              key={o.value}
              className={cx(
                'relative inline-flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-full px-4 text-base font-medium ring-1 ring-inset transition-colors duration-150',
                'has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest-600',
                checked
                  ? 'bg-forest-700 text-white ring-forest-700'
                  : 'bg-cream-50 text-ink-700 ring-cream-300 hover:bg-forest-50 hover:ring-forest-200',
              )}
            >
              <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggle(o.value)} />
              {checked && (
                <svg viewBox="0 0 20 20" className="size-4" fill="currentColor" aria-hidden>
                  <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.8 3.8 6.8-6.8a1 1 0 0 1 1.4 0Z" />
                </svg>
              )}
              {o.label}
            </label>
          );
        })}
      </div>
      {error && (
        <p id={`${id}-err`} className="mt-2 text-sm font-medium text-danger-600" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/**
 * Free-text tag entry (e.g. service cities): type and press Enter or comma
 * to add; each tag has a remove button.
 */
export function TagInput({
  label,
  hint,
  value,
  onChange,
  placeholder,
  error,
  max = 20,
  lockedValues = [],
}: {
  label: string;
  hint?: string;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  error?: string;
  max?: number;
  /** Shown as tags but cannot be removed (e.g. the home city). */
  lockedValues?: string[];
}) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const all = [...new Set([...lockedValues, ...value])];

  function add() {
    const v = draft.trim().replace(/\s+/g, ' ');
    if (!v) return;
    if (!all.some((x) => x.toLowerCase() === v.toLowerCase()) && all.length < max) onChange([...value, v]);
    setDraft('');
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add();
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-base font-semibold text-ink-900">
        {label}
      </label>
      {hint && <p className="-mt-0.5 text-sm text-ink-500">{hint}</p>}
      <div
        className={cx(
          'flex min-h-12 flex-wrap items-center gap-2 rounded-xl border bg-cream-50 px-2.5 py-2 shadow-inset',
          'focus-within:ring-4',
          error ? 'border-danger-600 focus-within:ring-danger-600/15' : 'border-cream-300 focus-within:border-forest-600 focus-within:ring-forest-600/15',
        )}
      >
        {all.map((v) => {
          const locked = lockedValues.some((l) => l.toLowerCase() === v.toLowerCase());
          return (
            <span key={v} className="inline-flex items-center gap-1 rounded-full bg-forest-50 py-1 pl-3 pr-1 text-base font-medium text-forest-800 ring-1 ring-forest-200">
              {v}
              {locked ? (
                <span className="px-2 text-xs text-forest-700">home</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onChange(value.filter((x) => x !== v))}
                  className="grid size-8 place-items-center rounded-full hover:bg-forest-100"
                  aria-label={`Remove ${v}`}
                >
                  <svg viewBox="0 0 20 20" className="size-3.5" fill="currentColor" aria-hidden>
                    <path d="M5.3 5.3a1 1 0 0 1 1.4 0L10 8.6l3.3-3.3a1 1 0 1 1 1.4 1.4L11.4 10l3.3 3.3a1 1 0 0 1-1.4 1.4L10 11.4l-3.3 3.3a1 1 0 0 1-1.4-1.4L8.6 10 5.3 6.7a1 1 0 0 1 0-1.4Z" />
                  </svg>
                </button>
              )}
            </span>
          );
        })}
        <input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={add}
          placeholder={all.length ? 'Add another…' : placeholder}
          aria-invalid={!!error || undefined}
          className="min-h-9 min-w-36 flex-1 bg-transparent px-1.5 text-base text-ink-900 placeholder:text-ink-500/70 focus:outline-none"
        />
      </div>
      {error && <p className="text-sm font-medium text-danger-600">{error}</p>}
    </div>
  );
}
