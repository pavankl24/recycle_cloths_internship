import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { PageSkeleton } from '../components/ui';
import { homePath, type Role } from '../types';
import { useAuth } from './AuthContext';

/**
 * Renders children only for a logged-in user whose role is allowed.
 * - Not logged in → /login (remembering where they wanted to go).
 * - Wrong role → their own home.
 * The server enforces the same rules; this only keeps the UI tidy.
 */
export function ProtectedRoute({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <PageSkeleton />;
  if (status === 'anonymous' || !user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (roles && !roles.includes(user.role)) return <Navigate to={homePath[user.role]} replace />;
  return <>{children}</>;
}

/** For /login and /register: a logged-in user goes straight to their home. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  if (status === 'loading') return <PageSkeleton />;
  if (user) return <Navigate to={homePath[user.role]} replace />;
  return <>{children}</>;
}

/** /dashboard and old /dashboard/:role links → the user's home. */
export function HomeRedirect() {
  const { user } = useAuth();
  return user ? <Navigate to={homePath[user.role]} replace /> : <Navigate to="/login" replace />;
}
