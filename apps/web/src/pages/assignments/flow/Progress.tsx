/** "שלב 1 מתוך 2" with a progress bar (only when a window asks two questions or more). */
export function Progress({ label, value, total }: { label: string; value: number; total: number }) {
  return (
    <div className="mb-2 space-y-1" data-flow-progress>
      <p className="text-sm font-medium text-navy-700">{label}</p>
      <div role="progressbar" aria-label={label} aria-valuemin={1} aria-valuemax={total} aria-valuenow={value} className="h-2 overflow-hidden rounded-full bg-navy-100">
        <div className="h-full rounded-full bg-teal-700" style={{ width: `${(value / total) * 100}%` }} />
      </div>
    </div>
  );
}
