/**
 * Runtime configuration read from Vite env variables (see .env.example).
 * The API base URL is configurable so the same frontend can later run
 * inside a native (Capacitor) shell that talks to the same backend.
 */
export const config = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api/v1',
  dataSource: (import.meta.env.VITE_DATA_SOURCE ?? 'mock') as 'mock' | 'http',
} as const;

export const APP_NAME_HE = 'גלגלוק';
export const APP_NAME_EN = 'GalgaLook';
