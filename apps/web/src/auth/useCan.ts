import { can, PERMISSION_DENIED_HINTS, type Permission } from '@galgalook/shared';
import { useAuth } from './useAuth.ts';

/** Whether the logged-in user may do this (same table the server enforces). */
export function useCan(permission: Permission): boolean {
  const auth = useAuth();
  return auth.status === 'authenticated' && can(auth.user.role, permission);
}

/** The short Hebrew reason an action is disabled for the current user. */
export function useDeniedHint(): string {
  const auth = useAuth();
  return auth.status === 'authenticated' ? PERMISSION_DENIED_HINTS[auth.user.role] : '';
}
