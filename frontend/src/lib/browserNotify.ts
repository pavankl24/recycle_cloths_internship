/**
 * Browser (system) notifications for new in-app notifications.
 *
 * - Permission is only requested from a button click (browsers block or
 *   penalise prompts that appear without a user action).
 * - Notifications are shown through the service worker (required on Android).
 * - They work while the app is open in any tab (including in the background).
 *   Alerts when the browser is fully closed need Web Push, which is future work.
 */

export type NotifyPermission = NotificationPermission | 'unsupported';

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;

export const notifyPermission = (): NotifyPermission => (notifySupported() ? Notification.permission : 'unsupported');

let registration: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registers /sw.js once (safe to call repeatedly). */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!notifySupported()) return Promise.resolve(null);
  registration ??= navigator.serviceWorker.register('/sw.js').catch(() => null);
  return registration;
}

/** Must be called from a click handler. Resolves to the final permission. */
export async function requestNotifyPermission(): Promise<NotifyPermission> {
  if (!notifySupported()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  const result = await Notification.requestPermission();
  if (result === 'granted') {
    await registerServiceWorker();
    await showSystemNotification('Notifications are on', 'We’ll let you know about verification and pickups here.', '/notifications');
  }
  return result;
}

export async function showSystemNotification(title: string, body: string, url: string | null): Promise<void> {
  if (notifyPermission() !== 'granted') return;
  const options: NotificationOptions = {
    body,
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: url ?? undefined, // same link → replace instead of stacking
    data: { url: url ?? '/notifications' },
  };
  try {
    const reg = await registerServiceWorker();
    if (reg) {
      await reg.showNotification(title, options);
      return;
    }
    new Notification(title, options);
  } catch {
    // Best effort only.
  }
}
