import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OpenRepairItem, RepairPhotoData, RepairStepInput } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** Repairs (Phase 4b) – always the real API. */

export function useOpenRepairs() {
  return useQuery({ queryKey: ['repairs', 'open'] as const, queryFn: () => authedRequest<OpenRepairItem[]>('/repairs') });
}

/** One photo (data URL). Photos never change, so they are kept for the whole visit. */
export function useRepairPhoto(id: string) {
  return useQuery({
    queryKey: ['repair-photo', id] as const,
    queryFn: () => authedRequest<RepairPhotoData>(`/repair-photos/${encodeURIComponent(id)}`),
    staleTime: Infinity,
  });
}

/** Opening / closing changes the chair, the lists and the dashboard: refresh them. */
function useRepairMutation(path: (wheelchairId: string) => string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ wheelchairId, input }: { wheelchairId: string; input: RepairStepInput }) =>
      authedRequest<{ repairId: string }>(path(wheelchairId), { method: 'POST', body: input }),
    onSettled: () =>
      Promise.all(['wheelchairs', 'repairs', 'patients', 'places', 'dashboard', 'chair-requests', 'notifications'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}

export const useStartRepair = () => useRepairMutation((id) => `/wheelchairs/${encodeURIComponent(id)}/repairs`);
export const useFinishRepair = () => useRepairMutation((id) => `/wheelchairs/${encodeURIComponent(id)}/repairs/close`);
