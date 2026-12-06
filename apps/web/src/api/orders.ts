import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ChairImportResult,
  ImportChairsInput,
  LastPrice,
  OrderFormInput,
  OrderQuery,
  OrderSaveResult,
  OrderView,
  PurchaseDocumentFile,
  ReceiptSuggestion,
  ReceiptView,
  ReceiveInput,
  SupplierFormInput,
  SupplierView,
  UpdateSupplierInput,
} from '@galgalook/shared';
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

/** The supplier's last price per model + size (orders.prices; empty supplier id = nothing to load). */
export function useLastPrices(supplierId: string) {
  return useQuery({
    queryKey: ['orders', 'last-prices', supplierId] as const,
    queryFn: () => authedRequest<LastPrice[]>(`/orders/last-prices?supplierId=${encodeURIComponent(supplierId)}`),
    enabled: Boolean(supplierId),
  });
}

function useOrderMutation<TVars, TResult extends OrderView>(fn: (vars: TVars) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    // Saving / cancelling an order also marks requests "הוזמן" / "פתוחה" (2026-12-06).
    onSettled: () =>
      Promise.all(['orders', 'suppliers', 'chair-requests', 'patients', 'notifications', 'dashboard'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}

export const useSaveOrder = () =>
  useOrderMutation(({ id, input }: { id?: string; input: OrderFormInput }) =>
    id
      ? authedRequest<OrderSaveResult>(`/orders/${encodeURIComponent(id)}`, { method: 'PUT', body: input })
      : authedRequest<OrderSaveResult>('/orders', { method: 'POST', body: input }),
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

// ---------- "צילום קבלה" (Phase 5c) ----------

/** Reads a receipt file (data URL) → a suggestion to check. Nothing is saved. */
export function useReceiptScan() {
  return useMutation({ mutationFn: (file: string) => authedRequest<ReceiptSuggestion>('/receipt-scans', { method: 'POST', body: { file } }) });
}

/** A kept receipt file, loaded only when opened. */
export function usePurchaseDocument(id: string | null) {
  return useQuery({
    queryKey: ['purchase-documents', id ?? ''] as const,
    queryFn: () => authedRequest<PurchaseDocumentFile>(`/purchase-documents/${encodeURIComponent(id!)}`),
    enabled: Boolean(id),
    staleTime: Infinity,
  });
}

// ---------- Importing chairs from a CSV file (Phase 5e) ----------

export function useImportChairs() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ImportChairsInput) => authedRequest<ChairImportResult>('/wheelchair-imports', { method: 'POST', body: input }),
    onSettled: () => Promise.all(['wheelchairs', 'dashboard', 'places', 'notifications', 'chair-requests'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}
