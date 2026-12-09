import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { XLSX_MIME, type ReportExcelFile, type ReportKind, type ReportPdfFile, type ReportPeriod, type ReportView } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** "דוחות" (Phase 6a) – always the real API. */
export interface ReportChoice {
  kind: ReportKind;
  year: number;
  period: ReportPeriod;
  departmentId: string | null;
  /** "כולל שמות מטופלים" (user, 2026-12-09). */
  includeNames: boolean;
}

export function reportQueryString(choice: ReportChoice): string {
  const params = new URLSearchParams({ kind: choice.kind, year: String(choice.year), period: choice.period });
  if (choice.departmentId) params.set('departmentId', choice.departmentId);
  if (choice.includeNames) params.set('includeNames', '1');
  return params.toString();
}

export function useReport(choice: ReportChoice) {
  const qs = reportQueryString(choice);
  return useQuery({
    queryKey: ['reports', qs] as const,
    queryFn: () => authedRequest<ReportView>(`/reports?${qs}`),
    // Changing a choice keeps the last report on the screen until the new one arrives.
    placeholderData: keepPreviousData,
    // A report with patient names is audited each time it is built – not again on every window focus.
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

/** "הורדה לאקסל" (6b): the server builds the file and records the export. */
export async function downloadReportExcel(choice: ReportChoice): Promise<{ fileName: string; data: Blob }> {
  const file = await authedRequest<ReportExcelFile>('/reports/excel', { method: 'POST', body: choiceBody(choice) });
  const bytes = Uint8Array.from(atob(file.contentBase64), (c) => c.charCodeAt(0));
  return { fileName: file.fileName, data: new Blob([bytes], { type: XLSX_MIME }) };
}

/** "שמירה כ-PDF" (user, 2026-12-09): the server makes the PDF and records it. */
export async function downloadReportPdf(choice: ReportChoice): Promise<{ fileName: string; data: Blob }> {
  const file = await authedRequest<ReportPdfFile>('/reports/pdf', { method: 'POST', body: choiceBody(choice) });
  const bytes = Uint8Array.from(atob(file.contentBase64), (c) => c.charCodeAt(0));
  return { fileName: file.fileName, data: new Blob([bytes], { type: 'application/pdf' }) };
}

/** Records "הדפסה" (the browser's print window) in the audit log (6b). */
export function recordReportPrinted(choice: ReportChoice): Promise<void> {
  return authedRequest<void>('/reports/printed', { method: 'POST', body: choiceBody(choice) });
}

function choiceBody(choice: ReportChoice) {
  return { kind: choice.kind, year: choice.year, period: choice.period, includeNames: choice.includeNames, ...(choice.departmentId ? { departmentId: choice.departmentId } : {}) };
}
