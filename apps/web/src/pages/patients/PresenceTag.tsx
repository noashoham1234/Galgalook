import { PRESENCE_LABELS, type PatientPresence } from '@galgalook/shared';

/**
 * The patient's state as a tag (2026-12-02): nothing for "במוסד"; "עתיד/ה להיכנס" (sky)
 * or "עזב/ה את המוסד" (grey).
 */
export function PresenceTag({ presence }: { presence: PatientPresence }) {
  if (presence === 'present') return null;
  const tone = presence === 'expected' ? 'bg-sky-50 text-sky-900 ring-sky-300' : 'bg-slate-100 text-slate-700 ring-slate-300';
  return (
    <span data-presence={presence} className={`rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ring-inset ${tone}`}>
      {PRESENCE_LABELS[presence]}
    </span>
  );
}
