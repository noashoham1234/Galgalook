import { useSyncExternalStore } from 'react';
import { getAuthState, subscribeAuth, type AuthState } from './session.ts';

/** The current login state; re-renders when it changes. */
export function useAuth(): AuthState {
  return useSyncExternalStore(subscribeAuth, getAuthState, getAuthState);
}
