import { config } from '../config.ts';
import { createMockApi } from './mockApi.ts';
import type { GalgaLookApi } from './types.ts';

function createApi(): GalgaLookApi {
  if (config.dataSource === 'http') {
    // Phase 2: an HTTP client for the NestJS API (config.apiBaseUrl) goes here.
    console.warn('VITE_DATA_SOURCE=http is not available before Phase 2. Falling back to demo data.');
  }
  return createMockApi();
}

/** The single data source used by the whole app. */
export const api: GalgaLookApi = createApi();

export * from './types.ts';
