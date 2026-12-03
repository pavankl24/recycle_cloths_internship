import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { api, configureApi } from '../lib/api';
import { clearSession, hasSession, refreshToken, setSession } from '../lib/session';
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
  /** Stores a session issued by the API outside login/register (password change). */
  adoptSession(res: AuthResponse): void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  // A refresh token in this tab means we can probably restore the session.
  const [status, setStatus] = useState<Status>(() => (hasSession() ? 'loading' : 'anonymous'));

  const logout = useCallback(
    (reason: LogoutReason = 'user') => {
      // Tell the API to end this session (best effort; the tab forgets it either way).
      const refresh = refreshToken();
      if (reason === 'user' && refresh) void api('/auth/logout', { method: 'POST', body: { refreshToken: refresh } }).catch(() => undefined);
      clearSession();
      // Navigation and auth state change in ONE transition, so React renders
      // the destination directly instead of a route guard redirecting first.
      startTransition(() => {
        if (reason === 'expired') navigate('/login', { replace: true, state: { expired: true } });
        else navigate('/', { replace: true });
        setUser(null);
        setStatus('anonymous');
      });
    },
    [navigate],
  );

  useEffect(() => {
    configureApi({ onUnauthorized: () => logout('expired') });
  }, [logout]);

  // Restore the user after a page reload: /users/me renews the access token
  // from the refresh token in sessionStorage first.
  useEffect(() => {
    if (status !== 'loading' || user) return;
    let cancelled = false;
    api<{ user: User }>('/users/me')
      .then(({ user }) => {
        if (cancelled) return;
        setUser(user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (cancelled) return;
        // A dead session already called logout via onUnauthorized; a network
        // error leaves the refresh token so a reload can try again.
        setStatus('anonymous');
      });
    return () => {
      cancelled = true;
    };
  }, [status, user]);

  /**
   * Stores the session and goes to `redirect(user)`. Navigation and state
   * updates share ONE transition; otherwise <GuestOnly> would see the new
   * user on /login and bounce to the default home before `redirect` applies.
   */
  const startSession = useCallback(
    (res: AuthResponse, redirect: (u: User) => string): User => {
      setSession(res);
      startTransition(() => {
        navigate(redirect(res.user), { replace: true });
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
      adoptSession: (res) => {
        setSession(res);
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
