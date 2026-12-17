import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Permission, UserRole } from '@galgalook/shared';
import type { Request } from 'express';

/** The authenticated caller, attached to the request by AuthGuard. */
export interface AuthContext {
  userId: string;
  sessionId: string;
  /** Read from the database on every request, so role changes apply at once. */
  role: UserRole;
  mustChangePassword: boolean;
}

export type AuthedRequest = Request & { auth?: AuthContext };

export const IS_PUBLIC = 'galgalook:isPublic';
/** Endpoint open without login (health, login, refresh, logout). Everything else requires a login. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/**
 * "הנהלה בכירה" (`senior_management`, 2026-12-17) sees only the dashboard and the reports – never patient data.
 * The guard refuses that role everywhere except on an endpoint (or controller) marked with this.
 */
export const ALLOW_SENIOR = 'galgalook:allowSeniorManagement';
export const AllowSeniorManagement = () => SetMetadata(ALLOW_SENIOR, true);

export const ALLOW_PENDING_PASSWORD = 'galgalook:allowPendingPassword';
/** Endpoint usable before a temporary password was replaced (me, change-password). */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD, true);

/** Injects the AuthContext of the caller. */
export const CurrentAuth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthContext => {
  const request = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!request.auth) throw new Error('CurrentAuth used on a public endpoint');
  return request.auth;
});

export const REQUIRED_PERMISSION = 'galgalook:requiredPermission';
/**
 * The caller's role must have this permission (see PERMISSIONS in @galgalook/shared).
 * Checked by AuthGuard after the login check; answers 403 with a Hebrew message.
 */
export const RequirePermission = (permission: Permission) => SetMetadata(REQUIRED_PERMISSION, permission);
