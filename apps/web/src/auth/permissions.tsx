import type { Permission } from '@galgalook/shared';
import { ShieldOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { PageHeader } from '../components/PageHeader.tsx';
import { buttonClass, cardClass } from '../components/ui.ts';
import { useAuth } from './useAuth.ts';
import { useCan } from './useCan.ts';

/** Page-level guard: shows the page only to users with the permission. */
export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const allowed = useCan(permission);
  if (allowed) return <>{children}</>;
  return <NoPermission />;
}

/** "הנהלה בכירה" (2026-12-17) has only these screens; every other address shows "אין הרשאה" (the server refuses the data too). */
const SENIOR_PATHS = ['/dashboard', '/reports'];

export function SeniorManagementGate({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const { pathname } = useLocation();
  const senior = auth.status === 'authenticated' && auth.user.role === 'senior_management';
  if (!senior || pathname === '/' || SENIOR_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return <>{children}</>;
  return <NoPermission />;
}

export function NoPermission() {
  const auth = useAuth();
  const role = auth.status === 'authenticated' ? auth.user.role : null;
  const toDashboard = role === 'management' || role === 'senior_management';
  return (
    <>
      <PageHeader title="אין הרשאה" />
      <section className={`${cardClass} flex flex-col items-center gap-4 px-6 py-14 text-center`}>
        <span className="flex size-16 items-center justify-center rounded-full bg-navy-50 text-navy-600">
          <ShieldOff aria-hidden="true" className="size-8" />
        </span>
        <p className="text-xl font-semibold text-navy-900">אין לך הרשאה לצפות בעמוד הזה.</p>
        <p className="max-w-lg text-navy-600">אם נראה לך שזו טעות, פנו למנהל/ת הפיזיותרפיה.</p>
        <Link to="/" className={buttonClass('secondary')}>
          {toDashboard ? 'חזרה ללוח הבקרה' : 'חזרה למחלקות'}
        </Link>
      </section>
    </>
  );
}

/**
 * A link-styled action that needs a permission. Not allowed → not shown at all
 * (decided 2026-11-29: no greyed-out buttons, no "no permission" hints). The
 * server refuses the action anyway.
 */
export function GuardedLink({
  permission,
  to,
  className,
  children,
}: {
  permission: Permission;
  to: string;
  className: string;
  children: ReactNode;
}) {
  const allowed = useCan(permission);
  if (!allowed) return null;
  return (
    <Link to={to} className={className}>
      {children}
    </Link>
  );
}
