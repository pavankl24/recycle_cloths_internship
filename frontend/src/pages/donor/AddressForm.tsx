import { useState, type FormEvent } from 'react';
import { LocateButton } from '../../components/LocateButton';
import { Alert, Button, Input, cx } from '../../components/ui';
import * as v from '../../lib/validators';
import type { Address, AddressInput, AddressLabel } from '../../types';

const LABELS: AddressLabel[] = ['Home', 'Work', 'Other'];

export const emptyAddress = (): AddressInput => ({ label: 'Home', line1: '', landmark: '', city: '', pincode: '', isDefault: false });

export const toInput = (a: Address): AddressInput => ({
  label: a.label,
  line1: a.line1,
  landmark: a.landmark ?? '',
  city: a.city,
  pincode: a.pincode,
  isDefault: a.isDefault,
  lat: a.lat,
  lng: a.lng,
});

function validate(a: AddressInput) {
  return v.compact({
    line1: v.firstError(a.line1, v.required('Enter the house number and street.'), v.minLength(5, 'Enter the house number and street.')),
    landmark: v.maxLength(120, 'Landmark is too long.')(a.landmark),
    city: v.city(a.city),
    pincode: v.pincode(a.pincode),
  });
}

/**
 * Add/edit address form. Validates on blur and on submit; server field errors
 * (passed in via `serverErrors`) are shown next to the matching field.
 */
export function AddressForm({
  initial,
  onSubmit,
  onCancel,
  submitting,
  serverErrors,
  formError,
  showDefaultToggle,
}: {
  initial: AddressInput;
  onSubmit: (a: AddressInput) => void;
  onCancel: () => void;
  submitting: boolean;
  serverErrors: Record<string, string>;
  formError: string | null;
  showDefaultToggle: boolean;
}) {
  const [a, setA] = useState<AddressInput>(initial);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const clientErrors = validate(a);
  const err = (f: keyof AddressInput) => serverErrors[f] ?? ((touched[f] || submitted) ? clientErrors[f] : undefined);
  const set = (f: keyof AddressInput) => (e: { target: { value: string } }) => setA((s) => ({ ...s, [f]: e.target.value }));
  const blur = (f: string) => () => setTouched((t) => ({ ...t, [f]: true }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (Object.keys(clientErrors).length) {
      // Move focus to the first invalid field for keyboard & screen-reader users.
      requestAnimationFrame(() => (e.target as HTMLFormElement).querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    onSubmit(a);
  }

  return (
    <form id="address-form" onSubmit={submit} noValidate className="flex flex-col gap-5">
      {formError && <Alert>{formError}</Alert>}
      <fieldset>
        <legend className="mb-2 text-base font-semibold">Label</legend>
        <div className="grid grid-cols-3 gap-2">
          {LABELS.map((l) => (
            <label
              key={l}
              className={cx(
                'flex min-h-12 cursor-pointer items-center justify-center rounded-xl text-base font-semibold ring-1 ring-inset transition-colors',
                'has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest-600',
                a.label === l ? 'bg-forest-700 text-white ring-forest-700' : 'bg-cream-50 text-ink-700 ring-cream-300 hover:bg-forest-50',
              )}
            >
              <input type="radio" name="label" value={l} checked={a.label === l} onChange={() => setA((s) => ({ ...s, label: l }))} className="sr-only" />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
      <LocateButton
        onLocated={(loc) =>
          setA((s) => ({
            ...s,
            // Keep anything the location lookup could not determine.
            line1: loc.line1 || s.line1,
            city: loc.city || s.city,
            pincode: loc.pincode || s.pincode,
            lat: loc.lat,
            lng: loc.lng,
          }))
        }
      />
      <Input label="House / flat and street" required autoComplete="street-address" value={a.line1} onChange={set('line1')} onBlur={blur('line1')} error={err('line1')} placeholder="12, 4th Cross, Indiranagar" />
      <Input label="Landmark" hint="Optional. Helps the pickup team find you." value={a.landmark} onChange={set('landmark')} onBlur={blur('landmark')} error={err('landmark')} placeholder="Near the temple" />
      <div className="grid gap-5 sm:grid-cols-2">
        <Input label="City" required autoComplete="address-level2" value={a.city} onChange={set('city')} onBlur={blur('city')} error={err('city')} />
        <Input label="PIN code" required inputMode="numeric" autoComplete="postal-code" maxLength={6} value={a.pincode} onChange={set('pincode')} onBlur={blur('pincode')} error={err('pincode')} />
      </div>
      {showDefaultToggle && (
        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl bg-cream-100 px-4 text-base ring-1 ring-inset ring-cream-300">
          <input type="checkbox" checked={!!a.isDefault} onChange={(e) => setA((s) => ({ ...s, isDefault: e.target.checked }))} className="size-5 accent-forest-700" />
          Use as my default pickup address
        </label>
      )}
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button variant="quiet" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={submitting}>
          Save address
        </Button>
      </div>
    </form>
  );
}
