import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreatePlaceInput,
  PatientFormValues,
  PatientListItem,
  PatientQuery,
  PlacesOverview,
  UpdatePlaceInput,
} from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** Patients and places ("מחלקות ומיקומים") – always the real API. */

const patientsKey = ['patients'] as const;
const placesKey = ['places'] as const;

function query(params: Record<string, string | readonly string[] | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') {
      if (value) search.set(key, value);
    } else for (const v of value ?? []) search.append(key, v);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function usePatients(filters: PatientQuery) {
  return useQuery({
    queryKey: [...patientsKey, filters],
    queryFn: () =>
      authedRequest<PatientListItem[]>(
        `/patients${query({ q: filters.q, department: filters.departmentId, status: filters.status, mine: filters.departmentIds })}`,
      ),
  });
}

/** Saving a patient can move a chair (department change): refresh chairs and the dashboard too. */
function useInventoryMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: patientsKey }),
        client.invalidateQueries({ queryKey: placesKey }),
        client.invalidateQueries({ queryKey: ['wheelchairs'] }),
        client.invalidateQueries({ queryKey: ['dashboard'] }),
        client.invalidateQueries({ queryKey: ['catalogs'] }),
      ]),
  });
}

export const useSavePatient = () =>
  useInventoryMutation(({ id, values }: { id?: string; values: PatientFormValues }) =>
    authedRequest<PatientListItem>(id ? `/patients/${id}` : '/patients', { method: id ? 'PUT' : 'POST', body: values }),
  );

export function usePlaces() {
  return useQuery({ queryKey: placesKey, queryFn: () => authedRequest<PlacesOverview>('/places') });
}

export const useAddPlace = () =>
  useInventoryMutation(({ kind, input }: { kind: 'departments' | 'storage'; input: CreatePlaceInput }) =>
    authedRequest<PlacesOverview>(`/places/${kind}`, { method: 'POST', body: input }),
  );

export const useUpdatePlace = () =>
  useInventoryMutation(({ kind, id, input }: { kind: 'departments' | 'storage'; id: string; input: UpdatePlaceInput }) =>
    authedRequest<PlacesOverview>(`/places/${kind}/${id}`, { method: 'PATCH', body: input }),
  );
