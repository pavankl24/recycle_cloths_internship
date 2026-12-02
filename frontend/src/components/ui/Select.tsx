import { forwardRef, type SelectHTMLAttributes } from 'react';
import { Field, controlClass, type FieldChromeProps } from './Field';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'>, Omit<FieldChromeProps, 'required'> {
  options: SelectOption[];
  /** Adds a first, empty option ("All cities", "Choose…"). */
  placeholder?: string;
}

/** Native <select> (best accessibility and mobile UX) with the shared field chrome. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, hideLabel, className, options, placeholder, ...props },
  ref,
) {
  return (
    <Field label={label} hint={hint} error={error} required={props.required} hideLabel={hideLabel} className={className}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          <select
            ref={ref}
            id={id}
            {...props}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={controlClass(invalid, 'appearance-none pr-11')}
          >
            {placeholder !== undefined && <option value="">{placeholder}</option>}
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <svg
            viewBox="0 0 20 20"
            className="pointer-events-none absolute right-4 top-1/2 size-5 -translate-y-1/2 text-ink-500"
            fill="currentColor"
            aria-hidden
          >
            <path d="M5.2 7.7a.75.75 0 0 1 1.06.02L10 11.6l3.74-3.88a.75.75 0 1 1 1.08 1.04l-4.28 4.44a.75.75 0 0 1-1.08 0L5.18 8.76a.75.75 0 0 1 .02-1.06Z" />
          </svg>
        </div>
      )}
    </Field>
  );
});
