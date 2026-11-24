import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { LoadingState } from '../components/States.tsx';
import { useAuth } from './useAuth.ts';

/**
 * Shows its children only to a logged-in user. Otherwise sends to the login page
 * (and back here afterwards). A user with a temporary password must change it first.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <LoadingState label="בודקים חיבור…" />
      </div>
    );
  }
  if (auth.status === 'anonymous') {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (auth.user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return <>{children}</>;
}
