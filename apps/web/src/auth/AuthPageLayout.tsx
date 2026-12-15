import { X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { cardClass } from '../components/ui.ts';
import { BrandLogo } from '../components/BrandLogo.tsx';

/** Centered card with the Wheelit logo, for the login and change-password screens. */
export function AuthPageLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-[#f8fafc] px-4 py-4 sm:py-8">
      <div className="w-full max-w-md">
        {/* The logo in the middle (user, 2026-12-15): ~35px on a phone, ~42px on a computer, the subtitle
            small (~14px) and close – the whole card fits on a phone screen without scrolling. */}
        <div className="mb-3 flex flex-col items-center gap-0.5 sm:mb-4" data-auth-brand>
          <BrandLogo className="h-[35px] sm:h-[42px]" />
          <p className="text-[0.78rem] leading-tight text-navy-600">ניהול כיסאות גלגלים</p>
        </div>
        <section className={`${cardClass} p-5 sm:p-8`} aria-labelledby="auth-title">
          <h1 id="auth-title" className="mb-4 text-xl font-bold text-navy-950 sm:mb-6">
            {title}
          </h1>
          {children}
        </section>
      </div>
    </main>
  );
}

/** How long an information / success message stays (errors stay until closed). */
export const NOTICE_MS = 5000;

/**
 * A form-level error or notice, announced to screen readers. A notice ("info")
 * disappears after 5 seconds; an error stays until it is closed or the
 * problem is fixed (give it key={message} so a new error shows again).
 */
export function FormAlert({ kind, children }: { kind: 'error' | 'info'; children: ReactNode }) {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (kind !== 'info') return;
    const timer = window.setTimeout(() => setClosed(true), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [kind]);
  if (closed) return null;
  const styles = kind === 'error' ? 'border-red-300 bg-red-50 text-red-900' : 'border-teal-200 bg-teal-50 text-teal-950';
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`mb-5 flex items-start gap-2 rounded-lg border p-3 ${styles}`}>
      <div className="flex-1">{children}</div>
      <button type="button" onClick={() => setClosed(true)} className="-m-1 rounded p-1 hover:bg-black/5" aria-label="סגירת הודעה">
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
