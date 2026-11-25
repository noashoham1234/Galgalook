import { FlaskConical } from 'lucide-react';
import { useDemoMode } from '../api/settings.ts';
import { common } from '../i18n/he.ts';

/** The explanation that fits the data source (in-browser demo vs. demo data in the database). */
function useDemoExplanation() {
  const { demo, persistent } = useDemoMode();
  return { demo, text: persistent ? common.demoDataSavedExplanation : common.demoDataExplanation };
}

/** Visible marker that everything on screen is fictional demo data (hidden with real data). */
export function DemoBadge() {
  const { demo, text } = useDemoExplanation();
  if (!demo) return null;
  return (
    <span
      title={text}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-amber-100 px-2 py-1 text-sm font-semibold text-amber-900 ring-1 ring-amber-300 ring-inset sm:px-3"
    >
      <FlaskConical aria-hidden="true" className="size-4" />
      {/* Phones: icon only (the page also shows the full demo notice). */}
      <span className="sr-only sm:not-sr-only">{common.demoData}</span>
    </span>
  );
}

export function DemoNotice() {
  const { demo, text } = useDemoExplanation();
  if (!demo) return null;
  return (
    <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{text}</span>
    </p>
  );
}
