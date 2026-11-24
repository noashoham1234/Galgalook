import { FlaskConical } from 'lucide-react';
import { common } from '../i18n/he.ts';

/** Visible marker that everything on screen is fictional demo data. */
export function DemoBadge() {
  return (
    <span
      title={common.demoDataExplanation}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-amber-100 px-2 py-1 text-sm font-semibold text-amber-900 ring-1 ring-amber-300 ring-inset sm:px-3"
    >
      <FlaskConical aria-hidden="true" className="size-4" />
      {/* Phones: icon only (the page also shows the full demo notice). */}
      <span className="sr-only sm:not-sr-only">{common.demoData}</span>
    </span>
  );
}

export function DemoNotice() {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{common.demoDataExplanation}</span>
    </p>
  );
}
