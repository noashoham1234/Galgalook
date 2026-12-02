import type { AuthTokenResponse, AuthUser, ChangePasswordInput } from '@galgalook/shared';
import { refreshTokenStore } from '../adapters/refreshTokenStore.ts';
import { ApiError, rawRequest, type RawRequestOptions } from '../api/http.ts';

/**
 * The login session of this browser tab.
 * - The access token (15 minutes) lives only in memory – never in localStorage.
 * - The refresh token is an httpOnly cookie (browser) or in secure storage (native),
 *   so a page reload restores the session with one /auth/refresh call.
 */
export type AuthState =
  | { status: 'loading' }
  | { status: 'anonymous'; reason?: 'expired' | 'logged-out' | 'logged-out-all' }
  | { status: 'authenticated'; user: AuthUser };

let state: AuthState = { status: 'loading' };
let accessToken: string | null = null;
const listeners = new Set<() => void>();

function setState(next: AuthState) {
  state = next;
  for (const listener of listeners) listener();
}

export const getAuthState = (): AuthState => state;

export function subscribeAuth(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function accept(response: AuthTokenResponse) {
  accessToken = response.accessToken;
  if (response.refreshToken) await refreshTokenStore.set(response.refreshToken);
  setState({ status: 'authenticated', user: response.user });
}

export async function login(fullName: string, password: string, rememberMe = false): Promise<AuthUser> {
  const response = await rawRequest<AuthTokenResponse>('/auth/login', {
    method: 'POST',
    body: { fullName, password, rememberMe },
  });
  await accept(response);
  return response.user;
}

/**
 * Gets a new access token with the refresh token. Concurrent callers share one
 * request, so a token is never rotated twice in parallel by this tab.
 */
let refreshing: Promise<boolean> | null = null;
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const stored = await refreshTokenStore.get();
      const response = await rawRequest<AuthTokenResponse>('/auth/refresh', {
        method: 'POST',
        body: stored ? { refreshToken: stored } : undefined,
      });
      await accept(response);
      return true;
    } catch (error) {
      // Offline: keep the current state; any other answer means the session is over.
      if (error instanceof ApiError && error.status === 0) return false;
      accessToken = null;
      await refreshTokenStore.set(null);
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Called once when the app starts: logged in again from the cookie, or not. */
let restoring: Promise<void> | null = null;
export function restoreSession(): Promise<void> {
  restoring ??= refreshSession().then((ok) => {
    if (!ok && state.status !== 'authenticated') setState({ status: 'anonymous' });
  });
  return restoring;
}

export async function logout(): Promise<void> {
  const stored = await refreshTokenStore.get();
  try {
    await rawRequest('/auth/logout', { method: 'POST', body: stored ? { refreshToken: stored } : undefined });
  } catch {
    // Even if the server cannot be reached, forget the session locally.
  }
  accessToken = null;
  await refreshTokenStore.set(null);
  setState({ status: 'anonymous', reason: 'logged-out' });
}

/** "יציאה מכל המכשירים": ends every session of this user (this device too). */
export async function logoutAll(): Promise<void> {
  await authedRequest('/auth/logout-all', { method: 'POST' });
  accessToken = null;
  await refreshTokenStore.set(null);
  setState({ status: 'anonymous', reason: 'logged-out-all' });
}

/** The session ended on the server (expired, logged out elsewhere, deactivated). */
function sessionExpired() {
  accessToken = null;
  void refreshTokenStore.set(null);
  setState({ status: 'anonymous', reason: 'expired' });
}

/**
 * An API call as the logged-in user. When the access token has expired it is
 * renewed once and the call repeated; if that fails the user is sent to login.
 */
export async function authedRequest<T>(path: string, options: Omit<RawRequestOptions, 'accessToken'> = {}): Promise<T> {
  try {
    return await rawRequest<T>(path, { ...options, accessToken });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
  }
  if (!(await refreshSession())) {
    sessionExpired();
    throw new ApiError(401, 'החיבור הסתיים. יש להתחבר מחדש.');
  }
  return rawRequest<T>(path, { ...options, accessToken });
}

export async function changePassword(input: ChangePasswordInput): Promise<AuthUser> {
  const user = await authedRequest<AuthUser>('/auth/change-password', { method: 'POST', body: input });
  setState({ status: 'authenticated', user });
  return user;
}

/** Stars (2026-12-02): the user's own "המחלקות שלי"; the logged-in user is updated at once. */
export async function setMyDepartments(departmentIds: string[]): Promise<AuthUser> {
  const user = await authedRequest<AuthUser>('/auth/me/departments', { method: 'PUT', body: { departmentIds } });
  setState({ status: 'authenticated', user });
  return user;
}

/** Tests only: put the store in a given state. */
export function setAuthStateForTests(next: AuthState, token: string | null = null) {
  accessToken = token;
  restoring = null;
  refreshing = null;
  setState(next);
}
