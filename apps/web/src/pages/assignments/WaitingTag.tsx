import { Clock } from 'lucide-react';

/** "מחכה לכיסא" (2026-12-02; wording 2026-12-09 "one door"): a transfer left the patient without a chair. */
export function WaitingTag() {
  return (
    <span data-waiting className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-medium text-amber-950 ring-1 ring-amber-300 ring-inset">
      <Clock aria-hidden="true" className="size-4" />
      מחכה לכיסא
    </span>
  );
}
