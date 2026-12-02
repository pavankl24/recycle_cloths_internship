import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cx } from './cx';
import { Field, controlClass, type FieldChromeProps } from './Field';

interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>, Omit<FieldChromeProps, 'required'> {
  /** Shows "120 / 2000" under the field when maxLength is set. */
  showCount?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, hideLabel, className, showCount, rows = 4, ...props },
  ref,
) {
  const length = typeof props.value === 'string' ? props.value.length : 0;
  return (
    <Field label={label} hint={hint} error={error} required={props.required} hideLabel={hideLabel} className={className}>
      {({ id, describedBy, invalid }) => (
        <>
          <textarea
            ref={ref}
            id={id}
            rows={rows}
            {...props}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={controlClass(invalid, 'resize-y leading-relaxed')}
          />
          {showCount && props.maxLength && (
            <p
              className={cx('-mt-0.5 text-right text-sm tabular-nums', length > props.maxLength * 0.9 ? 'text-terracotta-700' : 'text-ink-500')}
              aria-live="polite"
            >
              {length} / {props.maxLength}
            </p>
          )}
        </>
      )}
    </Field>
  );
});
