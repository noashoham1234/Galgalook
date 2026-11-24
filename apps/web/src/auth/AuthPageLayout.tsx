import type { ReactNode } from 'react';
import { cardClass } from '../components/ui.ts';
import { APP_NAME_HE } from '../config.ts';

/** Centered card with the app name, for the login and change-password screens. */
export function AuthPageLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-[#f8fafc] px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3">
          <img src="/icons/favicon.svg" alt="" aria-hidden="true" className="size-12 rounded-xl" />
          <div>
            <p className="text-2xl font-bold text-navy-900">{APP_NAME_HE}</p>
            <p className="text-sm text-navy-600">ניהול כיסאות גלגלים</p>
          </div>
        </div>
        <section className={`${cardClass} p-6 sm:p-8`} aria-labelledby="auth-title">
          <h1 id="auth-title" className="mb-6 text-xl font-bold text-navy-950">
            {title}
          </h1>
          {children}
        </section>
      </div>
    </main>
  );
}

/** A form-level error or notice, announced to screen readers. */
export function FormAlert({ kind, children }: { kind: 'error' | 'info'; children: ReactNode }) {
  const styles =
    kind === 'error' ? 'border-red-300 bg-red-50 text-red-900' : 'border-teal-200 bg-teal-50 text-teal-950';
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`mb-5 rounded-lg border p-3 ${styles}`}>
      {children}
    </div>
  );
}
