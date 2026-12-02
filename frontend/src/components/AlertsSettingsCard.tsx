import { useAuth } from '../auth/AuthContext';
import { NotifyPermissionControl } from './NotifyPermission';
import { PhoneVerify } from './PhoneVerify';
import { Card, CardHeader } from './ui';

/** Profile/account section: mobile verification + browser notifications. */
export function AlertsSettingsCard() {
  const { user } = useAuth();
  return (
    <Card>
      <CardHeader title="Mobile & notifications" description="How organizations and our team reach you." />
      <div className="space-y-6">
        <section aria-label="Mobile verification">
          <h3 className="mb-2 text-base font-semibold">Mobile number</h3>
          <PhoneVerify compact={!!user?.phoneVerified} />
        </section>
        <section aria-label="Browser notifications" className="border-t border-cream-300/70 pt-5">
          <h3 className="mb-1 text-base font-semibold">Browser notifications</h3>
          <p className="mb-3 text-sm text-ink-500">Get an alert on this device when something needs your attention.</p>
          <NotifyPermissionControl />
        </section>
      </div>
    </Card>
  );
}
