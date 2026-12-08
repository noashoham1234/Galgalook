import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ReportKind, ReportPeriod, ReportView } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** "דוחות" (Phase 6a) – always the real API. */
export interface ReportChoice {
  kind: ReportKind;
  year: number;
  period: ReportPeriod;
  departmentId: string | null;
}

export function reportQueryString(choice: ReportChoice): string {
  const params = new URLSearchParams({ kind: choice.kind, year: String(choice.year), period: choice.period });
  if (choice.departmentId) params.set('departmentId', choice.departmentId);
  return params.toString();
}

export function useReport(choice: ReportChoice) {
  const qs = reportQueryString(choice);
  return useQuery({
    queryKey: ['reports', qs] as const,
    queryFn: () => authedRequest<ReportView>(`/reports?${qs}`),
    // Changing a choice keeps the last report on the screen until the new one arrives.
    placeholderData: keepPreviousData,
  });
}
