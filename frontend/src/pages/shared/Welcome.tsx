import { useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../../auth/AuthContext';
import { BellIcon, PhoneIcon, PinIcon } from '../../components/icons';
import { NotifyPermissionControl } from '../../components/NotifyPermission';
import { PageHeader } from '../../components/PageHeader';
import { PhoneVerify } from '../../components/PhoneVerify';
import { Alert, Button, Card, Stepper, useToast } from '../../components/ui';
import { useDocumentTitle } from '../../hooks/useMisc';
import { api, ApiError } from '../../lib/api';
import { useEnter } from '../../lib/motion';
import { notifyPermission } from '../../lib/browserNotify';
import { GeoError, locateAddress } from '../../lib/geo';
import { homePath, type AddressInput } from '../../types';
import { AddressForm, emptyAddress } from '../donor/AddressForm';

type StepId = 'phone' | 'location' | 'notifications';

/**
 * First-run setup shown right after sign-up (and reachable later from the
 * dashboard): verify the mobile number, let donors fill their pickup address
 * from their location, and turn on notifications. Every step can be skipped.
 */
export function Welcome() {
  useDocumentTitle('Get started');
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  if (!user) return null;

  const steps: { id: StepId; label: string }[] = [
    { id: 'phone', label: 'Verify mobile' },
    ...(user.role === 'donor' ? [{ id: 'location' as const, label: 'Pickup address' }] : []),
    { id: 'notifications', label: 'Notifications' },
  ];
  // Safe in-app destination only (never an absolute URL from the query string).
  const nextParam = params.get('next');
  const next = nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : homePath[user.role];

  return <WelcomeSteps steps={steps} finish={() => navigate(next, { replace: true })} />;
}

function WelcomeSteps({ steps, finish }: { steps: { id: StepId; label: string }[]; finish: () => void }) {
  const { user } = useAuth();
  const [i, setI] = useState(() => (user?.phoneVerified ? 1 : 0));
  const step = steps[Math.min(i, steps.length - 1)]!;
  const stepRef = useEnter<HTMLDivElement>({ x: 16, y: 0 }, [step.id]);
  const advance = () => (i >= steps.length - 1 ? finish() : setI(i + 1));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        eyebrow={`Welcome, ${user?.name.split(' ')[0] ?? ''}!`}
        title="Let’s get you set up"
        description="Three quick steps so pickups go smoothly. You can skip any of them and come back later."
      />
      <Card padding="lg">
        <Stepper steps={steps} current={Math.min(i, steps.length - 1)} onStepClick={setI} />
        <div ref={stepRef} className="mt-8" key={step.id}>
          {step.id === 'phone' && (
            <StepBlock icon={<PhoneIcon />} title="Verify your mobile number" text="Organizations call this number to coordinate pickups, so we confirm it belongs to you.">
              <PhoneVerify onVerified={advance} />
            </StepBlock>
          )}
          {step.id === 'location' && <LocationStep onDone={advance} />}
          {step.id === 'notifications' && (
            <StepBlock
              icon={<BellIcon />}
              title="Get notified"
              text="We’ll let you know when your verification is reviewed, and when a pickup is accepted or scheduled."
            >
              <NotifyPermissionControl onDone={(p) => p === 'granted' && advance()} />
            </StepBlock>
          )}
        </div>
        <div className="mt-8 flex flex-col-reverse gap-2 border-t border-cream-300/70 pt-5 sm:flex-row sm:justify-between">
          <Button variant="quiet" onClick={finish}>
            Skip setup
          </Button>
          <Button variant="secondary" onClick={advance}>
            {i >= steps.length - 1 ? (notifyPermission() === 'granted' ? 'Finish' : 'Not now, finish') : 'Skip this step'}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function StepBlock({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="flex items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-forest-50 text-forest-700 ring-1 ring-forest-100">{icon}</span>
        <div>
          <h2 className="font-display text-2xl font-semibold">{title}</h2>
          <p className="mt-1 text-base text-ink-700">{text}</p>
        </div>
      </div>
      <div className="mt-6">{children}</div>
    </section>
  );
}

/** Donor step: ask for location, look up the address, let them review and save it. */
function LocationStep({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [draft, setDraft] = useState<AddressInput | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function locate() {
    setLocating(true);
    setGeoError(null);
    try {
      const a = await locateAddress();
      setDraft({ ...emptyAddress(), ...a, landmark: '', isDefault: true });
    } catch (err) {
      setGeoError(err instanceof GeoError ? err.message : 'Could not get your location.');
    } finally {
      setLocating(false);
    }
  }

  async function save(a: AddressInput) {
    setSaving(true);
    setServerErrors({});
    setFormError(null);
    try {
      await api('/addresses', { method: 'POST', body: { ...a, landmark: a.landmark || null, isDefault: true } });
      toast.success('Pickup address saved.');
      onDone();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setServerErrors(err.fieldErrors);
      else setFormError(err instanceof ApiError ? err.message : 'Could not save the address.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <StepBlock
      icon={<PinIcon />}
      title="Where should we pick up from?"
      text="Allow location and we’ll fill in your address. You can check and change it before saving."
    >
      {!draft ? (
        <div className="space-y-4">
          {geoError && <Alert tone="warning">{geoError}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button icon={<PinIcon size={20} />} onClick={() => void locate()} loading={locating}>
              Use my current location
            </Button>
            <Button variant="secondary" onClick={() => setDraft({ ...emptyAddress(), isDefault: true })}>
              Type it instead
            </Button>
          </div>
          <p className="text-sm text-ink-500">Your location is only used to suggest the address (looked up with OpenStreetMap).</p>
        </div>
      ) : (
        <AddressForm
          initial={draft}
          onSubmit={(a) => void save(a)}
          onCancel={() => setDraft(null)}
          submitting={saving}
          serverErrors={serverErrors}
          formError={formError}
          showDefaultToggle={false}
        />
      )}
    </StepBlock>
  );
}
