import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChairRequestQuery, ChairRequestStatus, ChairRequestView, CreateChairRequestInput, PatientActiveRequest } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** Chair requests (waiting list, Phase 4d) – always the real API. */

export function useChairRequests(query: ChairRequestQuery) {
  const params = new URLSearchParams();
  if (query.status === 'all') params.set('status', 'all');
  if (query.patientId) params.set('patientId', query.patientId);
  for (const id of query.departmentIds ?? []) params.append('department', id);
  const text = params.toString();
  return useQuery({
    queryKey: ['chair-requests', query] as const,
    queryFn: () => authedRequest<ChairRequestView[]>(`/chair-requests${text ? `?${text}` : ''}`),
  });
}

/** The patient's active request (for "תואמים לבקשה" in the chair picker); null when none. */
export function usePatientActiveRequest(patientId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['chair-requests', 'active-for', patientId ?? ''] as const,
    queryFn: async () => (await authedRequest<PatientActiveRequest | null | undefined>(`/patients/${encodeURIComponent(patientId!)}/active-request`)) ?? null,
    enabled: Boolean(patientId) && enabled,
  });
}

function useRequestMutation<TVars>(fn: (vars: TVars) => Promise<ChairRequestView>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => Promise.all(['chair-requests', 'notifications', 'dashboard', 'patients', 'orders'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}

export const useCreateChairRequest = () =>
  useRequestMutation((input: CreateChairRequestInput) => authedRequest<ChairRequestView>('/chair-requests', { method: 'POST', body: input }));

export const useChangeRequestStatus = () =>
  useRequestMutation(({ id, status, orderId }: { id: string; status: Exclude<ChairRequestStatus, 'open'>; orderId?: string | null }) =>
    authedRequest<ChairRequestView>(`/chair-requests/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: status === 'ordered' ? { status, orderId: orderId ?? null } : { status },
    }),
  );
