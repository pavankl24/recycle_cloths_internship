import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { Button, Card, CardHeader, PasswordInput, useToast } from './ui';

/** Change password via PUT /users/me (needs the current password). */
export function PasswordChangeCard() {
  const toast = useToast();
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
      await api('/users/me', { method: 'PUT', body: { currentPassword, newPassword } });
      setCurrent('');
      setNext('');
      toast.success('Password changed.');
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : 'Could not change password.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Password" description="Use at least 8 characters. Don’t reuse a password from another site." />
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
