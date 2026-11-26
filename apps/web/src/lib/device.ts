import { useSyncExternalStore } from 'react';

/**
 * "Phone" (decided 2026-11-25/26): a touch screen OR a narrow screen (below the
 * desktop layout breakpoint, 64rem = 1024px). Phones get camera scanning and no
 * dashboard; computers get the dashboard and no camera scanning.
 */
const PHONE_QUERY = '(pointer: coarse), (max-width: 63.99rem)';

export function isPhoneDevice(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches;
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Re-renders when the window crosses the phone / computer line (e.g. a resized window). */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, isPhoneDevice, () => false);
}
