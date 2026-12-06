import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CountStocktakeInput, OpenStocktakeInput, StocktakeCountResult, StocktakeDetail, StocktakeListItem } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** Stocktakes ("ספירת מלאי", Phase 5d) – always the real API. */

export function useStocktakes() {
  return useQuery({ queryKey: ['stocktakes', 'list'] as const, queryFn: () => authedRequest<StocktakeListItem[]>('/stocktakes') });
}

export function useStocktake(id: string | undefined) {
  return useQuery({
    queryKey: ['stocktakes', 'detail', id ?? ''] as const,
    queryFn: () => authedRequest<StocktakeDetail>(`/stocktakes/${encodeURIComponent(id!)}`),
    enabled: Boolean(id),
  });
}

function useStocktakeMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => client.invalidateQueries({ queryKey: ['stocktakes'] }) });
}

export const useOpenStocktake = () =>
  useStocktakeMutation((input: OpenStocktakeInput) => authedRequest<StocktakeDetail>('/stocktakes', { method: 'POST', body: input }));

export const useCountStocktake = (id: string) =>
  useStocktakeMutation((input: CountStocktakeInput) =>
    authedRequest<StocktakeCountResult>(`/stocktakes/${encodeURIComponent(id)}/count`, { method: 'POST', body: input }),
  );

export const useUncountStocktake = (id: string) =>
  useStocktakeMutation((wheelchairId: string) =>
    authedRequest<StocktakeCountResult>(`/stocktakes/${encodeURIComponent(id)}/uncount`, { method: 'POST', body: { wheelchairId } }),
  );

export const useCloseStocktake = (id: string) =>
  useStocktakeMutation((note: string) => authedRequest<StocktakeDetail>(`/stocktakes/${encodeURIComponent(id)}/close`, { method: 'POST', body: { note } }));
