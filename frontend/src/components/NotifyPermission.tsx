import { useState } from 'react';
import { notifyPermission, requestNotifyPermission, type NotifyPermission } from '../lib/browserNotify';
import { BellIcon, CheckIcon } from './icons';
import { Alert, Badge, Button } from './ui';

/** Shows the browser-notification state and asks for permission on click. */
export function NotifyPermissionControl({ onDone }: { onDone?: (p: NotifyPermission) => void }) {
  const [perm, setPerm] = useState<NotifyPermission>(notifyPermission());
  const [busy, setBusy] = useState(false);

  if (perm === 'unsupported') {
    return <Alert tone="info">This browser can’t show notifications. You’ll still see updates under the bell icon.</Alert>;
  }
  if (perm === 'granted') {
    return (
      <Badge tone="success">
        <CheckIcon size={16} /> Notifications are on
      </Badge>
    );
  }
  if (perm === 'denied') {
    return (
      <Alert tone="warning">
        Notifications are blocked for this site. To turn them on, click the lock icon next to the web address and allow
        Notifications, then reload the page.
      </Alert>
    );
  }
  return (
    <Button
      icon={<BellIcon size={20} />}
      loading={busy}
      onClick={async () => {
        setBusy(true);
        const p = await requestNotifyPermission();
        setPerm(p);
        setBusy(false);
        onDone?.(p);
      }}
    >
      Allow notifications
    </Button>
  );
}
