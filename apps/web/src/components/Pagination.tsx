import { ChevronLeft, ChevronRight } from 'lucide-react';
import { buttonClass } from './ui.ts';

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="עימוד" className="flex flex-wrap items-center justify-between gap-3 pt-4">
      <p className="text-sm text-navy-700" aria-live="polite">
        מציג <span className="ltr-nums">{`${from}–${to}`}</span> מתוך {total}
      </p>
      <div className="flex items-center gap-2">
        {/* In RTL, "previous" points right and "next" points left. */}
        <button
          type="button"
          className={buttonClass('secondary', 'px-3')}
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
        >
          <ChevronRight aria-hidden="true" className="size-5" />
          הקודם
        </button>
        <span className="px-1 text-sm text-navy-700">
          עמוד {page} מתוך {lastPage}
        </span>
        <button
          type="button"
          className={buttonClass('secondary', 'px-3')}
          onClick={() => onPageChange(page + 1)}
          disabled={page >= lastPage}
        >
          הבא
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
      </div>
    </nav>
  );
}
