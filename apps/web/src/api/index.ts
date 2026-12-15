import { config } from '../config.ts';
import { createHttpApi } from './httpApi.ts';
import { createMockApi } from './mockApi.ts';
import type { WheelitApi } from './types.ts';

/**
 * The single data source used by the whole app.
 * Default: the real API. VITE_DATA_SOURCE=mock uses the in-browser demo data
 * (resets on refresh) – useful only for working on screens without the server.
 */
export const api: WheelitApi = config.dataSource === 'mock' ? createMockApi() : createHttpApi();

export * from './types.ts';
