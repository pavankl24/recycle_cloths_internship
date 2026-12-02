import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Card } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import type { Role } from '../../types';

/**
 * Common frame for the Phase 1 placeholder dashboards. It calls the
 * role-guarded /dashboards/:role endpoint so the server-side role check is
 * exercised on every visit.
 */
export function DashboardShell({ role, title, children }: { role: Role; title: string; children?: ReactNode }) {
  const { user } = useAuth();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ message: string }>(`/dashboards/${role}`)
      .then((r) => !cancelled && setMessage(r.message))
      .catch((e: unknown) => !cancelled && setError(e instanceof ApiError ? e.message : 'Could not load dashboard.'));
    return () => {
      cancelled = true;
    };
  }, [role]);

  if (!user) return null;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-lg text-stone-600">{title}</p>
        <h1 className="text-3xl font-bold">Hello, {user.name.split(' ')[0]} 👋</h1>
      </div>

      {children}

      {error && <Alert>{error}</Alert>}
      <Card className="border-dashed text-center">
        <p className="text-xl font-semibold">Coming soon</p>
        <p className="mt-1 text-stone-700">{message ?? 'Loading…'}</p>
      </Card>

      <Card>
        <h2 className="mb-3 text-xl font-semibold">Your details</h2>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
          <dt className="font-semibold text-stone-600">Name</dt>
          <dd>{user.name}</dd>
          <dt className="font-semibold text-stone-600">Email</dt>
          <dd className="break-all">{user.email}</dd>
          <dt className="font-semibold text-stone-600">Mobile</dt>
          <dd>{user.phone ?? '—'}</dd>
        </dl>
      </Card>
    </div>
  );
}
