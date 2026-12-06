import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OpenRepairInput, OpenRepairItem, CloseRepairResult } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** Repairs ("בתיקון" as a simple state, 4R-d) – always the real API. */

export function useOpenRepairs() {
  return useQuery({ queryKey: ['repairs', 'open'] as const, queryFn: () => authedRequest<OpenRepairItem[]>('/repairs') });
}

/** Sending / getting back changes the chair, the lists and the dashboard: refresh them. */
function useRepairMutation<T extends { wheelchairId: string }, R extends { repairId: string }>(request: (vars: T) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSettled: () =>
      Promise.all(['wheelchairs', 'repairs', 'patients', 'places', 'dashboard', 'chair-requests', 'notifications'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}

/** "שליחה לתיקון" */
export const useStartRepair = () =>
  useRepairMutation(({ wheelchairId, note }: { wheelchairId: string; note: OpenRepairInput['note'] }) =>
    authedRequest<{ repairId: string }>(`/wheelchairs/${encodeURIComponent(wheelchairId)}/repairs`, { method: 'POST', body: { note } }),
  );

/** "חזר מתיקון" */
export const useFinishRepair = () =>
  useRepairMutation(({ wheelchairId }: { wheelchairId: string }) =>
    authedRequest<CloseRepairResult>(`/wheelchairs/${encodeURIComponent(wheelchairId)}/repairs/close`, { method: 'POST', body: {} }),
  );

/** "ביטול" right after "שליחה לתיקון" (2026-12-06): the chair is "תקין" again. */
export const useUndoRepair = () =>
  useRepairMutation(({ wheelchairId, repairId }: { wheelchairId: string; repairId: string }) =>
    authedRequest<{ repairId: string }>(`/wheelchairs/${encodeURIComponent(wheelchairId)}/repairs/${encodeURIComponent(repairId)}/undo`, {
      method: 'POST',
      body: {},
    }),
  );
