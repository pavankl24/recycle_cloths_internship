import { useId, type ReactNode } from 'react';
import { cx } from './cx';

/**
 * Label + hint + error wrapper shared by Input, Select and Textarea.
 * The render prop receives the ids to wire up aria-describedby correctly.
 */
export interface FieldChromeProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  /** Hide the visible label (still announced by screen readers). */
  hideLabel?: boolean;
  className?: string;
}

export function Field({
  label,
  hint,
  error,
  required,
  hideLabel,
  className,
  children,
}: FieldChromeProps & {
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const describedBy = [error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className={cx('text-base font-semibold text-ink-900', hideLabel && 'sr-only')}>
        {label}
        {required && (
          <span className="ml-0.5 text-aqua-600" aria-hidden>
            *
          </span>
        )}
        {required && <span className="sr-only"> (required)</span>}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="-mt-0.5 text-sm leading-snug text-ink-500">
          {hint}
        </p>
      )}
      {children({ id, describedBy, invalid: !!error })}
      {error && (
        <p id={`${id}-err`} className="flex items-start gap-1.5 text-sm font-medium text-danger-600">
          <svg viewBox="0 0 20 20" className="mt-0.5 size-4 shrink-0" fill="currentColor" aria-hidden>
            <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-.75 4.5a.75.75 0 0 1 1.5 0v4a.75.75 0 0 1-1.5 0v-4ZM10 14.75a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
          </svg>
          {error}
        </p>
      )}
    </div>
  );
}

/** Shared visual style for text-like controls. */
export const controlClass = (invalid: boolean, extra?: string) =>
  cx(
    'w-full min-h-12 rounded-xl border bg-mist-100 px-4 py-2.5 text-base text-ink-900',
    'placeholder:text-ink-500/70 transition-[border-color,box-shadow,background-color] duration-200',
    'hover:bg-mist-200/70 focus:bg-white focus:outline-none focus:ring-4',
    invalid
      ? 'border-danger-600 focus:border-danger-600 focus:ring-danger-600/15'
      : 'border-transparent focus:border-brand-600 focus:ring-brand-600/15',
    'disabled:cursor-not-allowed disabled:bg-mist-200 disabled:text-ink-500',
    extra,
  );
