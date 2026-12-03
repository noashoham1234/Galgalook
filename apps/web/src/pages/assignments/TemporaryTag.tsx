import { TEMPORARY_CHAIR_TAG } from '@galgalook/shared';

/** "זמני – הכיסא הפרטי בתיקון" next to a temporary chair (after the 4R review). */
export function TemporaryTag() {
  return (
    <span data-temporary className="inline-flex items-center rounded-full bg-violet-50 px-2.5 py-0.5 text-sm font-medium text-violet-900 ring-1 ring-violet-200 ring-inset">
      {TEMPORARY_CHAIR_TAG}
    </span>
  );
}
