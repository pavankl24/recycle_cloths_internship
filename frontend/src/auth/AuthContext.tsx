import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { api, configureApi } from '../lib/api';
import { clearSession, loadSession, saveSession, type StoredSession } from '../lib/session';
import { homePath, type AuthResponse, type RegisterPayload, type User } from '../types';

type Status = 'loading' | 'authenticated' | 'anonymous';
export type LogoutReason = 'user' | 'expired';

interface AuthState {
  status: Status;
  user: User | null;
  /** Logs in and navigates to redirect(user) (default: the role's home). */
  login(email: string, password: string, redirect?: (u: User) => string): Promise<User>;
  register(payload: RegisterPayload, redirect?: (u: User) => string): Promise<User>;
  logout(reason?: LogoutReason): void;
  setUser(user: User): void;
  /** Re-reads /users/me (e.g. after the organization profile changes). */
  refreshUser(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [session, setSession] = useState<StoredSession | null>(() => loadSession());
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>(session ? 'loading' : 'anonymous');

  // The api module reads the token through a ref so it always sees the latest.
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const logout = useCallback(
    (reason: LogoutReason = 'user') => {
      clearSession();
      // Navigation and auth state change in ONE transition, so React renders
      // the destination directly instead of a route guard redirecting first.
      startTransition(() => {
        if (reason === 'expired') navigate('/login', { replace: true, state: { expired: true } });
        else navigate('/', { replace: true });
        setSession(null);
        setUser(null);
        setStatus('anonymous');
      });
    },
    [navigate],
  );

  useEffect(() => {
    configureApi({
      getToken: () => sessionRef.current?.token ?? null,
      onUnauthorized: () => logout('expired'),
    });
  }, [logout]);

  // Restore the user after a page refresh (token is in sessionStorage).
  useEffect(() => {
    if (!session || user) return;
    let cancelled = false;
    api<{ user: User }>('/users/me')
      .then(({ user }) => {
        if (cancelled) return;
        setUser(user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (cancelled) return;
        // 401 already triggered logout via onUnauthorized; other errors also drop the session.
        clearSession();
        setSession(null);
        setStatus('anonymous');
      });
    return () => {
      cancelled = true;
    };
  }, [session, user]);

  // Log out automatically the moment the token expires.
  useEffect(() => {
    if (!session) return;
    const ms = session.expiresAt - Date.now();
    const timer = window.setTimeout(() => logout('expired'), Math.max(0, ms));
    return () => window.clearTimeout(timer);
  }, [session, logout]);

  /**
   * Stores the session and goes to `redirect(user)`. Navigation and state
   * updates share ONE transition; otherwise <GuestOnly> would see the new
   * user on /login and bounce to the default home before `redirect` applies.
   */
  const startSession = useCallback(
    (res: AuthResponse, redirect: (u: User) => string): User => {
      const s = saveSession(res.token);
      if (!s) throw new Error('Received an invalid session token.');
      startTransition(() => {
        navigate(redirect(res.user), { replace: true });
        setSession(s);
        setUser(res.user);
        setStatus('authenticated');
      });
      return res.user;
    },
    [navigate],
  );

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      login: async (email, password, redirect = (u) => homePath[u.role]) =>
        startSession(await api<AuthResponse>('/auth/login', { method: 'POST', body: { email, password } }), redirect),
      register: async (payload, redirect = (u) => homePath[u.role]) =>
        startSession(await api<AuthResponse>('/auth/register', { method: 'POST', body: payload }), redirect),
      logout,
      setUser,
      refreshUser: async () => {
        const res = await api<{ user: User }>('/users/me');
        setUser(res.user);
      },
    }),
    [status, user, startSession, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
