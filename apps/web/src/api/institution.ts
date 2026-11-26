import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccessoryRow, InstitutionSettings, NameLabelPatient, UpdateAccessoryInput, UpdateInstitutionInput } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';
import { queryKeys } from './hooks.ts';

/** Institution settings, the accessories catalog and name-label data – always the real API. */

const institutionKey = ['institution-settings'] as const;
const accessoriesKey = ['accessories'] as const;

export function useInstitutionSettings() {
  return useQuery({
    queryKey: institutionKey,
    queryFn: () => authedRequest<InstitutionSettings>('/settings/institution'),
    staleTime: 5 * 60_000,
  });
}

export function useSaveInstitutionSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateInstitutionInput) => authedRequest<InstitutionSettings>('/settings/institution', { method: 'PUT', body: input }),
    onSuccess: (saved) => client.setQueryData(institutionKey, saved),
  });
}

export function useAccessories() {
  return useQuery({ queryKey: accessoriesKey, queryFn: () => authedRequest<AccessoryRow[]>('/accessories') });
}

/** Changes to the catalog also change the chair form's choices (catalogs). */
function useAccessoryMutation<T>(fn: (vars: T) => Promise<AccessoryRow[]>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (rows) => {
      client.setQueryData(accessoriesKey, rows);
      await client.invalidateQueries({ queryKey: queryKeys.catalogs });
    },
  });
}

export function useAddAccessory() {
  return useAccessoryMutation((name: string) => authedRequest<AccessoryRow[]>('/accessories', { method: 'POST', body: { name } }));
}

export function useUpdateAccessory() {
  return useAccessoryMutation(({ id, input }: { id: string; input: UpdateAccessoryInput }) =>
    authedRequest<AccessoryRow[]>(`/accessories/${encodeURIComponent(id)}`, { method: 'PATCH', body: input }),
  );
}

/** Name, department, English name and chair accessories of the patients to print. */
export function useNameLabelPatients(ids: string[]) {
  return useQuery({
    queryKey: ['name-labels', ids] as const,
    queryFn: () => authedRequest<NameLabelPatient[]>('/patients/name-labels', { method: 'POST', body: { ids } }),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  });
}
