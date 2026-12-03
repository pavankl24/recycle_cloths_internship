import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader } from '../../components/PageHeader';
import { AlertsSettingsCard } from '../../components/AlertsSettingsCard';
import { DonorDataCard } from '../../components/DonorDataCard';
import { PasswordChangeCard } from '../../components/PasswordChangeCard';
import { Alert, Button, Card, CardHeader, Input, Select, SkeletonCard, useToast } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { formatDate, useDocumentTitle } from '../../hooks/useMisc';
import { api, ApiError } from '../../lib/api';
import * as v from '../../lib/validators';
import type { Address, DonorProfile as Profile } from '../../types';

export function DonorProfile() {
  useDocumentTitle('My profile');
  const toast = useToast();
  const { refreshUser } = useAuth();
  const profile = useFetch<{ profile: Profile }>('/donor/profile');
  const addresses = useFetch<{ addresses: Address[] }>('/addresses');

  const [form, setForm] = useState({ name: '', phone: '', defaultAddressId: '' });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Fill the form once the profile arrives.
  useEffect(() => {
    const p = profile.data?.profile;
    if (p) setForm({ name: p.name, phone: p.phone ?? '', defaultAddressId: p.defaultAddress?.id ?? '' });
  }, [profile.data]);

  const clientErrors = v.compact({
    name: v.required('Name is required.')(form.name),
    phone: v.indianMobile(form.phone),
  });
  const err = (f: 'name' | 'phone' | 'defaultAddressId') => serverErrors[f] ?? (touched[f] ? clientErrors[f] : undefined);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched({ name: true, phone: true });
    if (Object.keys(clientErrors).length) return;
    setSaving(true);
    setServerErrors({});
    try {
      const res = await api<{ profile: Profile }>('/donor/profile', {
        method: 'PUT',
        body: { name: form.name, phone: form.phone, ...(form.defaultAddressId ? { defaultAddressId: form.defaultAddressId } : {}) },
      });
      profile.setData(res);
      await refreshUser();
      toast.success('Profile saved.');
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setServerErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }

  const p = profile.data?.profile;

  return (
    <>
      <PageHeader title="My profile" description="Keep your details up to date so pickups go smoothly." />
      <div className="space-y-6">
        {profile.error ? (
          <Alert>{profile.error.message}</Alert>
        ) : !p ? (
          <SkeletonCard lines={5} />
        ) : (
          <Card>
            <CardHeader title="Your details" description={`Member since ${formatDate(p.createdAt)}`} />
            <form onSubmit={onSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
              <Input
                label="Full name"
                required
                autoComplete="name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                error={err('name')}
              />
              <Input
                label="Mobile number"
                required
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={16}
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
                error={err('phone')}
                hint="10-digit Indian mobile number."
              />
              <Input label="Email" value={p.email} disabled hint="Email can’t be changed yet." />
              {(addresses.data?.addresses.length ?? 0) > 0 ? (
                <Select
                  label="Default pickup address"
                  value={form.defaultAddressId}
                  onChange={(e) => setForm((f) => ({ ...f, defaultAddressId: e.target.value }))}
                  error={err('defaultAddressId')}
                  options={addresses.data!.addresses.map((a) => ({ value: a.id, label: `${a.label}: ${a.line1}, ${a.city}` }))}
                />
              ) : (
                <div className="flex flex-col justify-end text-base text-ink-700">
                  <p className="font-semibold text-ink-900">Default pickup address</p>
                  <p>
                    None yet.{' '}
                    <Link to="/donor/addresses" className="font-semibold text-forest-700 underline underline-offset-4">
                      Add an address
                    </Link>
                  </p>
                </div>
              )}
              <div className="sm:col-span-2">
                <Button type="submit" loading={saving}>
                  Save changes
                </Button>
              </div>
            </form>
          </Card>
        )}
        <AlertsSettingsCard />
        <PasswordChangeCard />
        <DonorDataCard />
      </div>
    </>
  );
}
