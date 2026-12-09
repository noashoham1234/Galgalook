import type { ReportView } from '@galgalook/shared';
import { createPortal } from 'react-dom';
import { ReportDocument } from './ReportDocument.tsx';

/**
 * The report for "הדפסה / שמירה כ-PDF" (6b): hidden on screen; when printing, only this is
 * printed (index.css), on A4 with margins and page numbers; table headers repeat on every page
 * and a row is never split. The browser does the Hebrew layout, as for the labels.
 */
export function ReportPrint({ view, institution }: { view: ReportView; institution: { name: string | null; logo: string | null } }) {
  return createPortal(
    <div className="print-root report-print" aria-hidden="true" data-report-print>
      <style>{`@page { size: A4 portrait; margin: 14mm 12mm 16mm; @bottom-center { content: "עמוד " counter(page) " מתוך " counter(pages); font-size: 9pt; color: #475569; } }`}</style>
      <ReportDocument view={view} institution={institution} idPrefix="print" />
    </div>,
    document.body,
  );
}
