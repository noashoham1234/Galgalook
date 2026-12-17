import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useAuth } from '../auth/useAuth.ts';
import { DesktopOnly } from './DesktopOnly.tsx';
import { homePathFor, PHONE_HOME } from './navigation.ts';

const roleOf = (auth: ReturnType<typeof useAuth>) => (auth.status === 'authenticated' ? auth.user.role : null);

/** "/" → the first screen of this role (management: the dashboard; others: "מחלקות"). */
export function HomeRedirect() {
  return <Navigate to={homePathFor(roleOf(useAuth()))} replace />;
}

/** Computers only – management also on a phone (the dashboard, 2026-12-15). */
export function ManagementOrDesktop({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const role = roleOf(auth);
  if (role === 'management' || role === 'senior_management') return <>{children}</>;
  return (
    <DesktopOnly fallback={PHONE_HOME} quiet>
      {children}
    </DesktopOnly>
  );
}
