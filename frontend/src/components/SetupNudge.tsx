import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { notifyPermission } from '../lib/browserNotify';
import { PhoneIcon } from './icons';
import { ButtonLink, Button } from './ui';

/**
 * Dashboard reminder until the user has verified their mobile number or made
 * a choice about notifications. Opens the welcome setup.
 */
export function SetupNudge() {
  const { user } = useAuth();
  const [hidden, setHidden] = useState(() => sessionStorage.getItem('dr.nudgeHidden') === '1');
  if (!user || hidden) return null;
  const needsPhone = !user.phoneVerified;
  const needsNotify = notifyPermission() === 'default';
  if (!needsPhone && !needsNotify) return null;

  const next = encodeURIComponent(window.location.pathname);
  return (
    <div
      className="mb-6 flex flex-col gap-4 rounded-r-2xl border-l-4 border-brand-500 bg-gradient-to-r from-brand-50 via-brand-50/40 to-transparent p-4 sm:flex-row sm:items-center sm:p-5"
      role="status"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-indigo-600 text-white shadow-glow">
        <PhoneIcon />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-xl font-semibold">Finish setting up your account</p>
        <p className="mt-0.5 text-base text-ink-700">
          {needsPhone ? 'Verify your mobile number so pickups can be coordinated' : 'Turn on notifications'}
          {needsPhone && needsNotify ? ', and turn on notifications.' : '.'}
        </p>
      </div>
      <div className="flex gap-2">
        <Button
          variant="quiet"
          size="sm"
          onClick={() => {
            sessionStorage.setItem('dr.nudgeHidden', '1');
            setHidden(true);
          }}
        >
          Later
        </Button>
        <ButtonLink to={`/welcome?next=${next}`} size="sm">
          Continue setup
        </ButtonLink>
      </div>
    </div>
  );
}
