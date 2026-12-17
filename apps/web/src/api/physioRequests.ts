import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ChangePhysioRequestInput,
  CreatePhysioRequestInput,
  PhysioRequestQuery,
  PhysioRequestStats,
  PhysioRequestView,
  ReportPeriod,
} from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** "פניות לפיזיותרפיה" (2026-12-14) – always the real API. */

export function usePhysioRequests(query: PhysioRequestQuery, enabled = true) {
  const params = new URLSearchParams();
  params.set('tab', query.tab ?? 'open');
  if (query.mine) params.set('mine', '1');
  if (query.patientId) params.set('patientId', query.patientId);
  return useQuery({
    queryKey: ['physio-requests', query] as const,
    queryFn: () => authedRequest<PhysioRequestView[]>(`/physio-requests?${params.toString()}`),
    enabled,
  });
}

/** One request with its steps ("חלון הפנייה"). */
export function usePhysioRequest(id: string) {
  return useQuery({
    queryKey: ['physio-requests', 'one', id] as const,
    queryFn: () => authedRequest<PhysioRequestView>(`/physio-requests/${encodeURIComponent(id)}`),
  });
}

export function usePhysioRequestStats(year: number, period: ReportPeriod) {
  return useQuery({
    queryKey: ['physio-requests', 'stats', year, period] as const,
    queryFn: () => authedRequest<PhysioRequestStats>(`/physio-requests/stats?year=${year}&period=${period}`),
    placeholderData: keepPreviousData,
  });
}

function useRequestMutation<TVars>(fn: (vars: TVars) => Promise<PhysioRequestView>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => Promise.all(['physio-requests', 'notifications', 'dashboard'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}

export const useSendPhysioRequest = () =>
  useRequestMutation((input: CreatePhysioRequestInput) => authedRequest<PhysioRequestView>('/physio-requests', { method: 'POST', body: input }));

export const useChangePhysioRequest = () =>
  useRequestMutation(({ id, ...body }: ChangePhysioRequestInput & { id: string }) =>
    authedRequest<PhysioRequestView>(`/physio-requests/${encodeURIComponent(id)}/status`, { method: 'POST', body }),
  );
