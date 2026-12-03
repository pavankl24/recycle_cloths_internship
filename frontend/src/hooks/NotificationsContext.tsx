import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ui';
import { api } from '../lib/api';
import { notifyPermission, showSystemNotification } from '../lib/browserNotify';
import type { AppNotification, Page } from '../types';

interface NotificationsState {
  latest: AppNotification[];
  unreadCount: number;
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
}

const Ctx = createContext<NotificationsState | null>(null);
const POLL_MS = 30_000;

/**
 * Keeps the bell's unread count fresh: loads on sign-in, polls every minute
 * the unread count every 30 s while the tab is visible, and refreshes when the tab regains focus.
 * (Push/real-time can replace polling later without changing consumers.)
 */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [latest, setLatest] = useState<AppNotification[]>([]);
  const [unreadCount, setUnread] = useState(0);
  const unreadRef = useRef(0);
  unreadRef.current = unreadCount;

  // Every refresh and every local change bumps this; a refresh response is
  // applied only if nothing happened after it started (no stale overwrite).
  const version = useRef(0);
  // Ids already known; null until the first load (existing items never alert).
  const seen = useRef<Set<string> | null>(null);
  const toast = useToast();

  const refresh = useCallback(async () => {
    if (!user) return;
    const mine = ++version.current;
    try {
      const res = await api<Page<AppNotification> & { unreadCount: number }>('/notifications?pageSize=6');
      if (mine !== version.current) return;
      setLatest(res.items);
      setUnread(res.unreadCount);

      // Alert about notifications that arrived since the last check:
      // a system notification when the tab is in the background, a toast otherwise.
      const fresh = seen.current ? res.items.filter((n) => !n.read && !seen.current!.has(n.id)) : [];
      seen.current = new Set([...(seen.current ?? []), ...res.items.map((n) => n.id)]);
      for (const n of fresh.reverse()) {
        if (document.visibilityState === 'hidden') void showSystemNotification('Donate & Reuse', n.message, n.link);
        else toast.info(n.message);
      }
    } catch {
      // Non-critical: keep showing the last known state.
    }
  }, [user, toast]);

  useEffect(() => {
    if (!user) {
      setLatest([]);
      setUnread(0);
      seen.current = null;
      return;
    }
    void refresh();
    // Cheap poll: only the unread count. The list is fetched when it changes.
    const poll = async () => {
      try {
        const { unreadCount: n } = await api<{ unreadCount: number }>('/notifications/unread-count');
        if (n !== unreadRef.current) await refresh();
      } catch {
        // Non-critical.
      }
    };
    const timer = window.setInterval(() => {
      // Polls while the tab is visible. Background tabs keep polling only if
      // system notifications are allowed (that's how they get delivered).
      if (document.visibilityState === 'visible' || notifyPermission() === 'granted') void poll();
    }, POLL_MS);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [user, refresh]);

  const markRead = useCallback(
    async (id: string) => {
      // Optimistic: update the badge immediately, then re-sync with the server.
      version.current++;
      setLatest((l) => l.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnread((c) => Math.max(0, c - 1));
      await api(`/notifications/${id}/read`, { method: 'PATCH' }).catch(() => undefined);
      await refresh();
    },
    [refresh],
  );

  const markAllRead = useCallback(async () => {
    version.current++;
    setLatest((l) => l.map((n) => ({ ...n, read: true })));
    setUnread(0);
    await api('/notifications/read-all', { method: 'PATCH' }).catch(() => undefined);
    await refresh();
  }, [refresh]);

  const value = useMemo(() => ({ latest, unreadCount, refresh, markRead, markAllRead }), [latest, unreadCount, refresh, markRead, markAllRead]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNotifications(): NotificationsState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useNotifications must be used inside <NotificationsProvider>');
  return ctx;
}
