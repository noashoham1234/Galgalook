import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrderFormInput, OrderQuery, OrderView, ReceiptView, ReceiveInput, SupplierFormInput, SupplierView, UpdateSupplierInput } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** Suppliers and orders (Phase 5a) – always the real API; physio manager and management only. */

export function useSuppliers(enabled = true) {
  return useQuery({ queryKey: ['suppliers'] as const, queryFn: () => authedRequest<SupplierView[]>('/suppliers'), enabled });
}

function useSupplierMutation<TVars>(fn: (vars: TVars) => Promise<SupplierView[]>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (list) => client.setQueryData(['suppliers'], list),
    onSettled: () => client.invalidateQueries({ queryKey: ['orders'] }),
  });
}

export const useAddSupplier = () =>
  useSupplierMutation((input: SupplierFormInput) => authedRequest<SupplierView[]>('/suppliers', { method: 'POST', body: input }));

export const useUpdateSupplier = () =>
  useSupplierMutation(({ id, input }: { id: string; input: UpdateSupplierInput }) =>
    authedRequest<SupplierView[]>(`/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', body: input }),
  );

export function useOrders(query: OrderQuery = {}, enabled = true) {
  return useQuery({
    queryKey: ['orders', 'list', query.status ?? 'all'] as const,
    queryFn: () => authedRequest<OrderView[]>(`/orders${query.status === 'active' ? '?status=active' : ''}`),
    enabled,
  });
}

export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: ['orders', 'detail', id ?? ''] as const,
    queryFn: () => authedRequest<OrderView>(`/orders/${encodeURIComponent(id!)}`),
    enabled: Boolean(id),
  });
}

function useOrderMutation<TVars>(fn: (vars: TVars) => Promise<OrderView>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => Promise.all(['orders', 'suppliers', 'chair-requests'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}

export const useSaveOrder = () =>
  useOrderMutation(({ id, input }: { id?: string; input: OrderFormInput }) =>
    id
      ? authedRequest<OrderView>(`/orders/${encodeURIComponent(id)}`, { method: 'PUT', body: input })
      : authedRequest<OrderView>('/orders', { method: 'POST', body: input }),
  );

export const useCancelOrder = () =>
  useOrderMutation(({ id, reason }: { id: string; reason: string }) =>
    authedRequest<OrderView>(`/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: { reason } }),
  );

// ---------- Receiving chairs (Phase 5b) ----------

export function useReceipts(enabled = true) {
  return useQuery({ queryKey: ['receipts'] as const, queryFn: () => authedRequest<ReceiptView[]>('/receipts'), enabled });
}

/** One receiving; the same idempotency key never creates chairs twice. */
export function useReceive() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ReceiveInput) => authedRequest<ReceiptView>('/receipts', { method: 'POST', body: input }),
    onSettled: () =>
      Promise.all(
        ['receipts', 'orders', 'suppliers', 'wheelchairs', 'dashboard', 'places', 'notifications', 'chair-requests'].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}

/** A random key per receiving dialog (crypto.randomUUID needs a secure page – fall back elsewhere). */
export function newIdempotencyKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
