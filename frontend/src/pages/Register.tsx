import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { Alert, Button, Card, PasswordField, TextField } from '../components/ui';
import { ApiError } from '../lib/api';
import { useFocusFirstError } from '../lib/useFocusFirstError';
import { dashboardPath, type OrgType, type RegisterPayload } from '../types';

type ChosenRole = 'donor' | 'ngo';

const roleOptions: { role: ChosenRole; title: string; text: string; icon: string }[] = [
  { role: 'donor', title: 'I want to donate', text: 'Give away clothes and household items you no longer use.', icon: '🎁' },
  {
    role: 'ngo',
    title: 'We collect donations',
    text: 'For NGOs, orphanages and individuals in need. Accounts are verified by our team.',
    icon: '🤝',
  },
];

const orgTypes: { value: OrgType; label: string }[] = [
  { value: 'ngo', label: 'NGO' },
  { value: 'orphanage', label: 'Orphanage' },
  { value: 'individual', label: 'Individual in need' },
];

export function Register() {
  const [params, setParams] = useSearchParams();
  const roleParam = params.get('role');
  const role: ChosenRole | null = roleParam === 'donor' || roleParam === 'ngo' ? roleParam : null;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <h1 className="text-3xl font-bold">Create your account</h1>
      {role ? (
        <RegisterForm role={role} onChangeRole={() => setParams({})} />
      ) : (
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 text-lg text-stone-700">First, tell us who you are:</legend>
          {roleOptions.map((o) => (
            <button
              key={o.role}
              type="button"
              onClick={() => setParams({ role: o.role })}
              className="flex min-h-24 items-start gap-4 rounded-2xl border-2 border-stone-300 bg-white p-5 text-left hover:border-brand-700 hover:bg-brand-50"
            >
              <span className="text-4xl" aria-hidden>
                {o.icon}
              </span>
              <span>
                <span className="block text-xl font-semibold">{o.title}</span>
                <span className="block text-stone-700">{o.text}</span>
              </span>
            </button>
          ))}
        </fieldset>
      )}
      <p className="text-center">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-brand-800 underline underline-offset-4">
          Log in
        </Link>
      </p>
    </div>
  );
}

function RegisterForm({ role, onChangeRole }: { role: ChosenRole; onChangeRole: () => void }) {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    orgType: 'ngo' as OrgType,
    orgName: '',
    registrationNo: '',
    city: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, error);

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);

    const base = { name: form.name, email: form.email, phone: form.phone, password: form.password };
    const payload: RegisterPayload =
      role === 'donor'
        ? { role, ...base }
        : {
            role,
            ...base,
            organization: {
              type: form.orgType,
              name: form.orgName,
              registrationNo: form.registrationNo.trim() || undefined,
              city: form.city,
            },
          };

    try {
      const user = await register(payload);
      navigate(dashboardPath[user.role], { replace: true });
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

  const isNgo = role === 'ngo';
  const regRequired = isNgo && form.orgType !== 'individual';

  return (
    <Card>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-50 px-4 py-2">
        <span className="font-semibold text-brand-800">
          {isNgo ? 'Registering to collect donations' : 'Registering as a donor'}
        </span>
        <Button type="button" variant="ghost" onClick={onChangeRole} className="!min-h-11 !px-3 !text-base">
          Change
        </Button>
      </div>

      <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {error && <Alert>{error}</Alert>}

        <TextField label={isNgo ? 'Contact person name' : 'Your full name'} autoComplete="name" required value={form.name} onChange={set('name')} error={fieldErrors.name} />
        <TextField label="Email" type="email" inputMode="email" autoComplete="email" required value={form.email} onChange={set('email')} error={fieldErrors.email} />
        <TextField
          label="Mobile number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          hint="10-digit Indian mobile number, used to coordinate pickups. Example: 98765 43210"
          placeholder="98765 43210"
          maxLength={16}
          value={form.phone}
          onChange={set('phone')}
          error={fieldErrors.phone}
        />
        <PasswordField
          label="Password"
          autoComplete="new-password"
          required
          hint="At least 8 characters."
          value={form.password}
          onChange={set('password')}
          error={fieldErrors.password}
        />

        {isNgo && (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-base font-semibold text-stone-800">
                Who will receive donations? <span className="text-red-700" aria-hidden>*</span>
              </legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {orgTypes.map((t) => (
                  <label
                    key={t.value}
                    className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-2 text-lg ${
                      form.orgType === t.value ? 'border-brand-700 bg-brand-50' : 'border-stone-300 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="orgType"
                      value={t.value}
                      checked={form.orgType === t.value}
                      onChange={set('orgType')}
                      className="size-5 accent-brand-700"
                    />
                    {t.label}
                  </label>
                ))}
              </div>
              {fieldErrors['organization.type'] && (
                <p className="text-base font-medium text-red-700">{fieldErrors['organization.type']}</p>
              )}
            </fieldset>
            <TextField
              label={form.orgType === 'individual' ? 'Name to show donors' : 'Organization name'}
              required
              value={form.orgName}
              onChange={set('orgName')}
              error={fieldErrors['organization.name']}
            />
            <TextField
              label="NGO Darpan ID"
              required={regRequired}
              hint={
                regRequired
                  ? 'Your NITI Aayog Darpan Unique ID: state code / year / 7 digits, e.g. MH/2017/0123456.'
                  : 'Optional for individuals. Format: MH/2017/0123456.'
              }
              placeholder="MH/2017/0123456"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={20}
              value={form.registrationNo}
              onChange={set('registrationNo')}
              error={fieldErrors['organization.registrationNo']}
            />
            <TextField label="City" autoComplete="address-level2" required value={form.city} onChange={set('city')} error={fieldErrors['organization.city']} />
            <Alert tone="info">Our team will verify your details before donors can choose you.</Alert>
          </>
        )}

        <Button type="submit" loading={submitting} className="w-full">
          Create account
        </Button>
      </form>
    </Card>
  );
}
