/**
 * Runtime configuration read from Vite env variables (see .env.example).
 * The API base URL is configurable so the same frontend can later run
 * inside a native (Capacitor) shell that talks to the same backend.
 */
export const config = {
  // Default: same address as the site (the dev server forwards /api to the API),
  // so it works from a phone too. A native app (Phase 7) sets a full https:// URL.
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? '/api/v1',
  dataSource: (import.meta.env.VITE_DATA_SOURCE ?? 'mock') as 'mock' | 'http',
} as const;

export const APP_NAME_HE = 'גלגלוק';
export const APP_NAME_EN = 'GalgaLook';
