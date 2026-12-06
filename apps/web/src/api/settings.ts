import { useQuery } from '@tanstack/react-query';
import type { AuthSettings } from '@galgalook/shared';
import { config } from '../config.ts';
import { rawRequest } from './http.ts';

/** Public server settings (session lengths, demo mode). Loaded once. */
export function useAppSettings() {
  return useQuery({
    queryKey: ['app-settings'],
    queryFn: () => rawRequest<AuthSettings>('/auth/settings'),
    staleTime: Infinity,
    retry: 1,
  });
}

/** Whether to show the "נתוני הדגמה" badge: in-browser demo data, or a server in demo mode. */
export function useDemoMode(): { demo: boolean; persistent: boolean } {
  const settings = useAppSettings();
  if (config.dataSource === 'mock') return { demo: true, persistent: false };
  return { demo: settings.data?.demoMode ?? false, persistent: true };
}

/**
 * The site address used in QR label links: the server setting PUBLIC_APP_URL
 * when set (production), otherwise the address this page is opened on.
 */
export function useQrLinkBase(): string {
  const settings = useAppSettings();
  return settings.data?.publicAppUrl ?? window.location.origin;
}

/** "צילום קבלה" (5c) is on: the server has a receipt reader. Off → the button is not shown at all. */
export function useReceiptReading(): boolean {
  return useAppSettings().data?.receiptReading ?? false;
}
