import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { WheelchairFormValues, WheelchairQuery } from '@galgalook/shared';
import { api } from './index.ts';

export const queryKeys = {
  catalogs: ['catalogs'] as const,
  dashboard: ['dashboard'] as const,
  wheelchairs: ['wheelchairs'] as const,
  wheelchairList: (q: WheelchairQuery) => ['wheelchairs', 'list', q] as const,
  wheelchair: (id: string) => ['wheelchairs', 'detail', id] as const,
};

export function useCatalogs() {
  return useQuery({ queryKey: queryKeys.catalogs, queryFn: () => api.getCatalogs(), staleTime: Infinity });
}

export function useDashboard() {
  return useQuery({ queryKey: queryKeys.dashboard, queryFn: () => api.getDashboard() });
}

export function useWheelchairList(query: WheelchairQuery) {
  return useQuery({
    queryKey: queryKeys.wheelchairList(query),
    queryFn: () => api.listWheelchairs(query),
    placeholderData: keepPreviousData,
  });
}

export function useWheelchair(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.wheelchair(id ?? ''),
    queryFn: () => api.getWheelchair(id!),
    enabled: Boolean(id),
  });
}

export function useSaveWheelchair(id: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (values: WheelchairFormValues) =>
      id ? api.updateWheelchair(id, values) : api.createWheelchair(values),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.wheelchairs }),
        client.invalidateQueries({ queryKey: queryKeys.dashboard }),
      ]);
    },
  });
}

/** "הוצאה משימוש" (physio manager only; the server checks it too). */
export function useRetireWheelchair(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) => api.retireWheelchair(id, reason),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.wheelchairs }),
        client.invalidateQueries({ queryKey: queryKeys.dashboard }),
      ]);
    },
  });
}
