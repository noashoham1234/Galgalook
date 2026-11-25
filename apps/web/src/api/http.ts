import { CLIENT_HEADER } from '@galgalook/shared';
import { refreshTokenStore } from '../adapters/refreshTokenStore.ts';
import { config } from '../config.ts';

export interface FieldError {
  path: string;
  message: string;
}

/** An error answer from the API, with the Hebrew message to show. */
export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: FieldError[];
  /** A machine-readable reason, e.g. DUPLICATE_PATIENT_NAME (a warning the user may override). */
  readonly code: string | undefined;

  constructor(status: number, message: string, fieldErrors: FieldError[] = [], code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.code = code;
  }
}

/** No answer from the server: offline, or the server is restarting / unavailable. */
export const NETWORK_ERROR_MESSAGE = 'אין חיבור לשרת כרגע. נסו שוב בעוד כמה שניות.';
/** Answers that mean "the server is not available right now" (proxy/gateway errors). */
const UNAVAILABLE_STATUSES = new Set([502, 503, 504]);
const GENERIC_ERROR_MESSAGE = 'משהו השתבש. נסו שוב.';

export interface RawRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  accessToken?: string | null;
}

/**
 * One HTTP call to the API (no login handling – see auth/session.ts).
 * Always sends the client header, which the server requires (CSRF protection).
 */
export async function rawRequest<T>(path: string, options: RawRequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { [CLIENT_HEADER]: refreshTokenStore.kind, Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;

  let response: Response;
  try {
    response = await fetch(`${config.apiBaseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      // Sends/receives the httpOnly refresh cookie (same site only).
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }

  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const body = (data ?? {}) as { message?: unknown; errors?: unknown; code?: unknown };
    if (UNAVAILABLE_STATUSES.has(response.status)) {
      // Treated like "no connection" (status 0): the user stays logged in and can retry.
      throw new ApiError(0, NETWORK_ERROR_MESSAGE);
    }
    const message = typeof body.message === 'string' ? body.message : GENERIC_ERROR_MESSAGE;
    const errors = Array.isArray(body.errors) ? (body.errors as FieldError[]) : [];
    throw new ApiError(response.status, message, errors, typeof body.code === 'string' ? body.code : undefined);
  }
  return data as T;
}
