import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { StepDelivered, StepListItems } from '../../components/illustrations';
import { Alert, Button, Card, Input, PasswordInput, cx } from '../../components/ui';
import { useDocumentTitle } from '../../hooks/useMisc';
import { ApiError } from '../../lib/api';
import { useEnter } from '../../lib/motion';
import { useFocusFirstError } from '../../lib/useFocusFirstError';
import * as v from '../../lib/validators';

type ChosenRole = 'donor' | 'ngo';

const roleOptions: { role: ChosenRole; title: string; text: string; art: ReactNode }[] = [
  { role: 'donor', title: 'I want to donate', text: 'Give clothes and household things you no longer use. Pickup is free.', art: <StepListItems /> },
  {
    role: 'ngo',
    title: 'We collect donations',
    text: 'For NGOs, orphanages and individuals in need. Our team verifies every profile.',
    art: <StepDelivered />,
  },
];

export function Register() {
  useDocumentTitle('Create your account');
  const [params, setParams] = useSearchParams();
  const roleParam = params.get('role');
  const role: ChosenRole | null = roleParam === 'donor' || roleParam === 'ngo' ? roleParam : null;

  return (
    <div className="paper">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="text-center text-3xl font-semibold">Create your free account</h1>
        <p className="mt-2 text-center text-lg text-ink-700">
          {role ? 'Just a few details and you’re in.' : 'First, tell us how you’d like to take part.'}
        </p>

        {role ? (
          <RegisterForm role={role} onChangeRole={() => setParams({})} />
        ) : (
          <fieldset className="mt-8 grid gap-5 sm:grid-cols-2">
            <legend className="sr-only">Choose your account type</legend>
            {roleOptions.map((o) => (
              <button
                key={o.role}
                type="button"
                onClick={() => setParams({ role: o.role })}
                className="group flex flex-col rounded-3xl bg-cream-50 p-5 text-left shadow-soft ring-1 ring-cream-300/70 transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lift hover:ring-forest-200"
              >
                <span className="block rounded-2xl bg-cream-100 p-2">{o.art}</span>
                <span className="mt-4 block font-display text-2xl font-semibold group-hover:text-forest-800">{o.title}</span>
                <span className="mt-1 block text-base text-ink-700">{o.text}</span>
                <span className="mt-4 font-semibold text-forest-700">Continue →</span>
              </button>
            ))}
          </fieldset>
        )}

        <p className="mt-8 text-center text-base text-ink-700">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-forest-700 underline decoration-2 underline-offset-4 hover:text-forest-900">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}

function RegisterForm({ role, onChangeRole }: { role: ChosenRole; onChangeRole: () => void }) {
  const enterRef = useEnter<HTMLDivElement>({ y: 20 });
  const { register } = useAuth();
  // Where to continue after sign-up (only same-site paths, e.g. an organization page).
  const from = (useLocation().state as { from?: string } | null)?.from;
  const donorNext = from && from.startsWith('/') && !from.startsWith('//') ? from : '/donor';
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, error);

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setFieldErrors(({ [key]: _, ...rest }) => rest); // clear the server error once the user edits
  };
  const blur = (key: keyof typeof form) => () => setTouched((t) => ({ ...t, [key]: true }));
  const isNgo = role === 'ngo';

  // Instant feedback (same rules as the server) after a field is left.
  const clientErrors = v.compact({
    name: v.required('Name is required.')(form.name),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? undefined : 'Enter a valid email address.',
    phone: v.indianMobile(form.phone),
    password: form.password.length >= 8 ? undefined : 'Password must be at least 8 characters.',
  });
  const err = (k: keyof typeof form) => fieldErrors[k] ?? (touched[k] ? clientErrors[k] : undefined);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setTouched({ name: true, email: true, phone: true, password: true });
    if (Object.keys(clientErrors).length) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setSubmitting(true);
    try {
      // First-run setup (verify mobile, location, notifications), then NGOs
      // continue into the onboarding wizard and donors to their home.
      await register({ role, ...form }, () => `/welcome?next=${encodeURIComponent(isNgo ? '/ngo/onboarding' : donorNext)}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fieldErrors);
        setError(err.message);
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card ref={enterRef} className="mx-auto mt-8 max-w-xl" padding="lg">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-forest-50 px-4 py-2.5 ring-1 ring-forest-100">
        <span className="font-semibold text-forest-800">{isNgo ? 'Organization account' : 'Donor account'}</span>
        <Button variant="ghost" size="sm" onClick={onChangeRole}>
          Change
        </Button>
      </div>
      <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {error && <Alert>{error}</Alert>}
        <Input label={isNgo ? 'Your name (contact person)' : 'Your full name'} autoComplete="name" required value={form.name} onChange={set('name')} onBlur={blur('name')} error={err('name')} />
        <Input label="Email" type="email" inputMode="email" autoComplete="email" required value={form.email} onChange={set('email')} onBlur={blur('email')} error={err('email')} />
        <Input
          label="Mobile number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          hint="10-digit Indian mobile number. Used only to coordinate pickups."
          placeholder="98765 43210"
          maxLength={16}
          value={form.phone}
          onChange={set('phone')}
          onBlur={blur('phone')}
          error={err('phone')}
        />
        <PasswordInput label="Password" autoComplete="new-password" required hint="At least 8 characters." value={form.password} onChange={set('password')} onBlur={blur('password')} error={err('password')} />
        {isNgo && (
          <p className={cx('rounded-2xl bg-saffron-50 px-4 py-3 text-base text-saffron-700 ring-1 ring-inset ring-saffron-300')}>
            Next, you’ll set up your organization profile (about 5 minutes). Keep your NGO Darpan ID handy.
          </p>
        )}
        <Button type="submit" size="lg" loading={submitting} className="w-full">
          {isNgo ? 'Create account & continue' : 'Create account'}
        </Button>
      </form>
    </Card>
  );
}
