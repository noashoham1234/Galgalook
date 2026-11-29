import { can, type Permission } from '@galgalook/shared';
import { useAuth } from './useAuth.ts';

/**
 * Whether the logged-in user may do this (same table the server enforces).
 * A forbidden action is simply not shown – no greyed-out button, no hint (2026-11-29).
 */
export function useCan(permission: Permission): boolean {
  const auth = useAuth();
  return auth.status === 'authenticated' && can(auth.user.role, permission);
}
