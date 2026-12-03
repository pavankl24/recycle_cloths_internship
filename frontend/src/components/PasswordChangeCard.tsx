import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { api, ApiError } from '../lib/api';
import type { AuthResponse } from '../types';
import { Button, Card, CardHeader, PasswordInput, useToast } from './ui';

/**
 * Change password via POST /users/me/password (needs the current password).
 * The API signs out every other device and returns a fresh session for this tab.
 */
export function PasswordChangeCard() {
  const toast = useToast();
  const { user, adoptSession } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Read from the form too: a browser-autofilled value may not be in state yet.
    const fd = new FormData(e.currentTarget);
    const currentPassword = String(fd.get('currentPassword') ?? current);
    const newPassword = String(fd.get('newPassword') ?? next);
    const errs: Record<string, string> = {};
    if (!currentPassword) errs.currentPassword = 'Enter your current password.';
    if (newPassword.length < 8) errs.newPassword = 'New password must be at least 8 characters.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      adoptSession(await api<AuthResponse>('/users/me/password', { method: 'POST', body: { currentPassword, newPassword } }));
      setCurrent('');
      setNext('');
      toast.success('Password changed. Other devices have been signed out.');
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : 'Could not change password.');
    } finally {
      setSaving(false);
    }
  }

  if (user?.demoAccount) {
    return (
      <Card>
        <CardHeader title="Password" description="This is a shared demo account, so its password cannot be changed." />
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader title="Password" description="Use at least 8 characters. Don’t reuse a password from another site. Changing it signs you out on other devices." />
      <form onSubmit={onSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
        <PasswordInput label="Current password" name="currentPassword" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} error={errors.currentPassword} />
        <PasswordInput label="New password" name="newPassword" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} error={errors.newPassword} />
        <div className="sm:col-span-2">
          <Button type="submit" variant="secondary" loading={saving}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  );
}
