import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AddChairsInput, ChairAdditionView, ChairImportResult, ImportChairsInput, PurchaseDocumentFile, ReceiptSuggestion } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** "הוספת כיסאות" (2026-12-07): by hand, from a scanned order document, or from a CSV file. Always the real API. */

const REFRESH = ['wheelchairs', 'dashboard', 'places', 'notifications', 'chair-requests', 'stocktakes'];

/** One addition; the same idempotency key never creates chairs twice. */
export function useAddChairs() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AddChairsInput) => authedRequest<ChairAdditionView>('/wheelchair-additions', { method: 'POST', body: input }),
    onSettled: () => Promise.all(REFRESH.map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}

export function useImportChairs() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ImportChairsInput) => authedRequest<ChairImportResult>('/wheelchair-imports', { method: 'POST', body: input }),
    onSettled: () => Promise.all(REFRESH.map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}

/** Reads a scanned order document (data URL) → a suggestion to check. Nothing is saved. */
export function useReceiptScan() {
  return useMutation({ mutationFn: (file: string) => authedRequest<ReceiptSuggestion>('/receipt-scans', { method: 'POST', body: { file } }) });
}

/** A kept order document, loaded only when opened. */
export function usePurchaseDocument(id: string | null) {
  return useQuery({
    queryKey: ['purchase-documents', id ?? ''] as const,
    queryFn: () => authedRequest<PurchaseDocumentFile>(`/purchase-documents/${encodeURIComponent(id!)}`),
    enabled: Boolean(id),
    staleTime: Infinity,
  });
}

/** A random key per addition screen (crypto.randomUUID needs a secure page – fall back elsewhere). */
export function newIdempotencyKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
