import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { StepDelivered } from '../../components/illustrations';
import { Alert, Button, Card, Input, PasswordInput } from '../../components/ui';
import { useDocumentTitle } from '../../hooks/useMisc';
import { ApiError } from '../../lib/api';
import { useEnter } from '../../lib/motion';
import { useFocusFirstError } from '../../lib/useFocusFirstError';
import { homePath } from '../../types';

export function Login() {
  const enterRef = useEnter<HTMLDivElement>({ y: 20 });
  useDocumentTitle('Log in');
  const { login } = useAuth();
  const location = useLocation();
  const state = location.state as { from?: string; expired?: boolean } | null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, error);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);
    try {
      await login(email, password, (user) => state?.from ?? homePath[user.role]);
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
    <div className="paper">
      <div className="mx-auto grid max-w-page items-center gap-10 px-4 py-10 sm:px-6 lg:px-10 sm:py-16 lg:grid-cols-2">
        <div ref={enterRef} className="mx-auto w-full max-w-md">
          <h1 className="text-3xl font-semibold">Welcome back</h1>
          <p className="mt-2 text-lg text-ink-700">Log in to manage your donations and pickups.</p>
          {state?.expired && (
            <Alert tone="info" className="mt-5">
              Your session ended, so we logged you out to keep your account safe. Please log in again.
            </Alert>
          )}
          <Card className="mt-6" padding="lg">
            <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
              {error && <Alert>{error}</Alert>}
              <Input
                label="Email"
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={fieldErrors.email}
              />
              <PasswordInput
                label="Password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={fieldErrors.password}
              />
              <Button type="submit" size="lg" loading={submitting} className="w-full">
                Log in
              </Button>
            </form>
          </Card>
          <p className="mt-6 text-center text-base text-ink-700">
            New here?{' '}
            <Link to="/register" className="font-semibold text-forest-700 underline decoration-2 underline-offset-4 hover:text-forest-900">
              Create a free account
            </Link>
          </p>
        </div>
        <div className="hidden lg:block">
          <div className="mx-auto max-w-md rounded-[2rem] bg-cream-50 p-8 shadow-soft ring-1 ring-cream-300/70">
            <StepDelivered />
            <p className="mt-6 font-display text-2xl font-semibold">Every pickup reaches someone who needs it.</p>
            <p className="mt-2 text-base text-ink-700">Donations go only to organizations our team has verified.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
