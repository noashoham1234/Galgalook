import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useIsPhone } from '../lib/device.ts';

/** Shows its content on computers only; a phone is sent to `fallback`. */
export function DesktopOnly({ fallback, children }: { fallback: string; children: ReactNode }) {
  return useIsPhone() ? <Navigate to={fallback} replace /> : <>{children}</>;
}
