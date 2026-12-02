import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Spinner } from '../components/Spinner';
import { dashboardPath, type Role } from '../types';
import { useAuth } from './AuthContext';

/**
 * Renders children only for a logged-in user whose role is allowed.
 * - Not logged in → /login (remembering where they wanted to go).
 * - Wrong role → their own dashboard.
 * The server enforces the same rules; this is only for a smooth UI.
 */
export function ProtectedRoute({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <Spinner label="Loading your account…" />;
  if (status === 'anonymous' || !user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={dashboardPath[user.role]} replace />;
  }
  return <>{children}</>;
}

/** For /login and /register: a logged-in user goes straight to their dashboard. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  if (status === 'loading') return <Spinner label="Loading…" />;
  if (user) return <Navigate to={dashboardPath[user.role]} replace />;
  return <>{children}</>;
}
