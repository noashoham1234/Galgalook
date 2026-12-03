import { Printer, X } from 'lucide-react';
import { buttonClass } from './ui.ts';

/**
 * The bar that appears at the bottom once something is chosen for printing (the chair list,
 * "הדפסת מדבקות", a department page): how many are chosen, "ביטול הבחירה" and the print
 * button. Sticky above the phone's bottom bar.
 */
export function PrintSelectionBar({
  countLabel,
  printLabel,
  onPrint,
  onClear,
}: {
  countLabel: string;
  printLabel: string;
  onPrint: () => void;
  onClear: () => void;
}) {
  return (
    <div
      data-print-bar
      className="sticky bottom-20 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-teal-200 bg-white/95 p-3 shadow-lg backdrop-blur lg:bottom-4"
    >
      <p className="me-auto font-semibold text-navy-950" aria-live="polite">
        {countLabel}
      </p>
      <button type="button" className={buttonClass('ghost')} onClick={onClear}>
        <X aria-hidden="true" className="size-5" />
        ביטול הבחירה
      </button>
      <button type="button" className={buttonClass('primary')} onClick={onPrint}>
        <Printer aria-hidden="true" className="size-5" />
        {printLabel}
      </button>
    </div>
  );
}
