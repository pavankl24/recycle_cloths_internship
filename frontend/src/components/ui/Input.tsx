import { forwardRef, useRef, useState, type ChangeEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { Field, controlClass, type FieldChromeProps } from './Field';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>, Omit<FieldChromeProps, 'required'> {
  /** Element inside the right edge of the input, e.g. a Show/Hide button. */
  trailing?: ReactNode;
  /** Text/icon inside the left edge, e.g. "+91". */
  leading?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, hideLabel, className, trailing, leading, ...props },
  ref,
) {
  return (
    <Field label={label} hint={hint} error={error} required={props.required} hideLabel={hideLabel} className={className}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          {leading && (
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-ink-500">{leading}</span>
          )}
          <input
            ref={ref}
            id={id}
            {...props}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={controlClass(invalid, [leading ? 'pl-12' : '', trailing ? 'pr-24' : ''].join(' '))}
          />
          {trailing && <div className="absolute inset-y-0 right-1.5 flex items-center">{trailing}</div>}
        </div>
      )}
    </Field>
  );
});

/**
 * Password input with a large Show/Hide toggle.
 *
 * Browser password managers sometimes autofill the field without React
 * receiving an input event. Toggling Show then re-rendered the field from the
 * (empty) state and wiped the visible password. We copy any value the browser
 * put in the DOM into the form state before toggling and on blur, so what the
 * user sees is always what gets submitted.
 */
export function PasswordInput(props: Omit<InputProps, 'type' | 'trailing'>) {
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const { onChange, onBlur, value } = props;

  const syncFromDom = () => {
    const el = ref.current;
    if (el && onChange && typeof value === 'string' && el.value !== value) {
      onChange({ target: el, currentTarget: el } as ChangeEvent<HTMLInputElement>);
    }
  };

  return (
    <Input
      {...props}
      ref={ref}
      type={visible ? 'text' : 'password'}
      onBlur={(e) => {
        syncFromDom();
        onBlur?.(e);
      }}
      trailing={
        <button
          type="button"
          onClick={() => {
            syncFromDom();
            setVisible((v) => !v);
          }}
          className="min-h-10 rounded-lg px-3 text-sm font-semibold text-forest-700 hover:bg-forest-50"
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      }
    />
  );
}
