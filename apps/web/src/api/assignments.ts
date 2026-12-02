import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AssignChairInput, AssignmentResult, ChainChairInput, ChainResult, PatientDetail, ReturnChairInput } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** Assign / return / the transfer chain (Phase 4, 4R-c) and the patient page – always the real API. */

export const patientKey = (id: string) => ['patients', 'detail', id] as const;

export function usePatient(id: string | undefined) {
  return useQuery({
    queryKey: patientKey(id ?? ''),
    queryFn: () => authedRequest<PatientDetail>(`/patients/${encodeURIComponent(id!)}`),
    enabled: Boolean(id),
  });
}

/** Every flow changes chairs, patients, places and the dashboard: refresh them all (also after a refusal – the data was out of date). */
function useAssignmentMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () =>
      Promise.all(['patients', 'wheelchairs', 'places', 'dashboard', 'chair-requests', 'notifications', 'repairs'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}

export const useAssignChair = () =>
  useAssignmentMutation((input: AssignChairInput) => authedRequest<AssignmentResult>('/assignments', { method: 'POST', body: input }));

export const useReturnChair = () =>
  useAssignmentMutation(({ wheelchairId, input }: { wheelchairId: string; input: ReturnChairInput }) =>
    authedRequest<AssignmentResult>(`/wheelchairs/${encodeURIComponent(wheelchairId)}/return`, { method: 'POST', body: input }),
  );

/** The transfer chain: assign / replace / take someone's chair and on down the chain, saved together. */
export const useChainChairs = () =>
  useAssignmentMutation((input: ChainChairInput) => authedRequest<ChainResult>('/assignments/chain', { method: 'POST', body: input }));

/** "לא צריך/ה כיסא": removes "ממתין/ה לכיסא". */
export const useClearWaiting = () =>
  useAssignmentMutation((patientId: string) => authedRequest<{ ok: true }>(`/patients/${encodeURIComponent(patientId)}/waiting/clear`, { method: 'POST' }));
