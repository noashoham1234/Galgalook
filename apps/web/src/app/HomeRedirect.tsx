import { can } from '@galgalook/shared';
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

/** `children` for computers only – management gets its own dashboard, also on a phone (2026-12-15, 2026-12-17). */
export function ManagementOrDesktop({ management, children }: { management: ReactNode; children: ReactNode }) {
  if (can(roleOf(useAuth()), 'dashboard.management')) return <>{management}</>;
  return (
    <DesktopOnly fallback={PHONE_HOME} quiet>
      {children}
    </DesktopOnly>
  );
}
