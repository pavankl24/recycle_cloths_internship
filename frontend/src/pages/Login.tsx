import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { Alert, Button, Card, PasswordField, TextField } from '../components/ui';
import { ApiError } from '../lib/api';
import { useFocusFirstError } from '../lib/useFocusFirstError';
import { dashboardPath } from '../types';

export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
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
      const user = await login(email, password);
      navigate(state?.from ?? dashboardPath[user.role], { replace: true });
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
    <div className="mx-auto flex max-w-md flex-col gap-5">
      <h1 className="text-3xl font-bold">Log in</h1>
      {state?.expired && <Alert tone="info">Your session has ended. Please log in again.</Alert>}
      <Card>
        <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          {error && <Alert>{error}</Alert>}
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
          />
          <PasswordField
            label="Password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
          />
          <Button type="submit" loading={submitting} className="w-full">
            Log in
          </Button>
        </form>
      </Card>
      <p className="text-center">
        New here?{' '}
        <Link to="/register" className="font-semibold text-brand-800 underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </div>
  );
}
