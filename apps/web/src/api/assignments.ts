import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AssignChairInput,
  AssignmentResult,
  PatientDetail,
  ReplaceChairInput,
  ReturnChairInput,
  TransferChairInput,
  TransferResult,
} from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** Assign / return / replace (Phase 4) and the patient page – always the real API. */

export const patientKey = (id: string) => ['patients', 'detail', id] as const;

export function usePatient(id: string | undefined) {
  return useQuery({
    queryKey: patientKey(id ?? ''),
    queryFn: () => authedRequest<PatientDetail>(`/patients/${encodeURIComponent(id!)}`),
    enabled: Boolean(id),
  });
}

/** Every flow changes chairs, patients, places and the dashboard: refresh them all (also after a refusal – the data was out of date). */
function useAssignmentMutation<TVars, TResult extends AssignmentResult = AssignmentResult>(fn: (vars: TVars) => Promise<TResult>) {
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

export const useReplaceChair = () =>
  useAssignmentMutation(({ patientId, input }: { patientId: string; input: ReplaceChairInput }) =>
    authedRequest<AssignmentResult>(`/patients/${encodeURIComponent(patientId)}/replace-chair`, { method: 'POST', body: input }),
  );

export const useTransferChair = () =>
  useAssignmentMutation((input: TransferChairInput) => authedRequest<TransferResult>('/assignments/transfer', { method: 'POST', body: input }));
