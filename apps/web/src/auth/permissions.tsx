import type { Permission } from '@galgalook/shared';
import { ShieldOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { PageHeader } from '../components/PageHeader.tsx';
import { buttonClass, cardClass } from '../components/ui.ts';
import { useCan, useDeniedHint } from './useCan.ts';

/** Page-level guard: shows the page only to users with the permission. */
export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const allowed = useCan(permission);
  if (allowed) return <>{children}</>;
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
          חזרה ללוח הבקרה
        </Link>
      </section>
    </>
  );
}

/**
 * A link-styled action that needs a permission. Allowed: the link. Not allowed:
 * a greyed-out button with the reason shown under it (and read by screen readers).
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
  const hint = useDeniedHint();
  if (allowed) {
    return (
      <Link to={to} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" disabled className={className}>
        {children}
        <span className="sr-only"> – {hint}</span>
      </button>
      <span aria-hidden="true" className="text-xs text-navy-600">
        {hint}
      </span>
    </span>
  );
}
