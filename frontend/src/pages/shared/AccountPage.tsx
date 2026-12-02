import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader } from '../../components/PageHeader';
import { AlertsSettingsCard } from '../../components/AlertsSettingsCard';
import { PasswordChangeCard } from '../../components/PasswordChangeCard';
import { Button, Card, CardHeader, Input, useToast } from '../../components/ui';
import { formatDate, formatPhone, useDocumentTitle } from '../../hooks/useMisc';
import { api, ApiError } from '../../lib/api';
import * as v from '../../lib/validators';
import type { User } from '../../types';

/** Account settings for organization and admin users (donors use /donor/profile). */
export function AccountPage() {
  useDocumentTitle('Account');
  const toast = useToast();
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({ name: user?.name ?? '', phone: formatPhone(user?.phone ?? null) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  if (!user) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const errs = v.compact({
      name: v.required('Name is required.')(form.name),
      phone: form.phone.trim() ? v.indianMobile(form.phone) : undefined,
    });
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const res = await api<{ user: User }>('/users/me', {
        method: 'PUT',
        body: { name: form.name, ...(form.phone.trim() ? { phone: form.phone } : {}) },
      });
      setUser(res.user);
      toast.success('Account updated.');
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Account settings" description="Your personal login details." />
      <div className="space-y-6">
        <Card>
          <CardHeader title="Your details" description={`Member since ${formatDate(user.createdAt)}`} />
          <form onSubmit={onSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
            <Input label="Full name" required autoComplete="name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} error={errors.name} />
            <Input label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" maxLength={16} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} error={errors.phone} hint="10-digit Indian mobile number." />
            <Input label="Email" value={user.email} disabled hint="Email can’t be changed yet." />
            <div className="flex items-end">
              <Button type="submit" loading={saving}>
                Save changes
              </Button>
            </div>
          </form>
        </Card>
        <AlertsSettingsCard />
        <PasswordChangeCard />
      </div>
    </>
  );
}
