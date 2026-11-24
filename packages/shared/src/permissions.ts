import { z } from 'zod';
import { fullNameSchema, USER_ROLES, usernameSchema, type UserRole } from './auth.ts';

/**
 * What each role may do – the single source for the server (enforcement) and the
 * UI (hide / disable). Viewing screens is allowed to every logged-in user,
 * except reports. Matches the matrix in the spec ("Users and permissions").
 */
export const PERMISSIONS = {
  /** Add / edit users, roles, reset passwords, deactivate, log users out everywhere. */
  'users.manage': ['physio_manager', 'management'],
  'reports.view': ['physio_manager', 'management'],
  /** Add / edit chairs, move to repair and back, move between storage rooms. */
  'chairs.edit': ['physiotherapist', 'physio_manager'],
  'chairs.retire': ['physio_manager'],
  'assignments.manage': ['physiotherapist', 'physio_manager'],
  /** QR labels and patient name labels. */
  'labels.print': ['physiotherapist', 'physio_manager'],
  'qr.rotate': ['physio_manager'],
  /** Add / edit patients and move them between departments. */
  'patients.edit': ['physiotherapist', 'physio_manager'],
  /** Departments, storage rooms and other catalogs. */
  'catalogs.edit': ['physiotherapist', 'physio_manager'],
  'requests.create': ['physiotherapist', 'physio_manager'],
  /** See all chair requests and mark them ordered / supplied / cancelled. */
  'requests.manage': ['physio_manager'],
} as const satisfies Record<string, readonly UserRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: UserRole | null | undefined, permission: Permission): boolean {
  return !!role && (PERMISSIONS[permission] as readonly UserRole[]).includes(role);
}

/** Short Hebrew explanations for a disabled action (shown next to / on the control). */
export const PERMISSION_DENIED_HINTS: Record<UserRole, string> = {
  physiotherapist: 'פעולה זו מותרת רק למנהל/ת פיזיותרפיה.',
  physio_manager: 'אין לך הרשאה לפעולה זו.',
  management: 'להנהלה הרשאת צפייה בלבד.',
};

export const FORBIDDEN_MESSAGE = 'אין לך הרשאה לבצע את הפעולה הזו.';

// ---------- User management ----------

export const userRoleSchema = z.enum(USER_ROLES, { error: 'יש לבחור תפקיד' });

export const createUserSchema = z.object({
  fullName: fullNameSchema,
  username: usernameSchema,
  role: userRoleSchema,
});
export type CreateUserInput = z.input<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    role: userRoleSchema.optional(),
  })
  .refine((v) => v.fullName !== undefined || v.role !== undefined, { error: 'לא נשלח שינוי' });
export type UpdateUserInput = z.input<typeof updateUserSchema>;

/** One row in the user management list (never includes the password hash). */
export interface ManagedUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  active: boolean;
  /** A temporary password was set and not yet replaced. */
  mustChangePassword: boolean;
  /** Temporarily locked after wrong passwords. */
  locked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

/** Answer when a temporary password was created – shown once, never stored in clear. */
export interface TemporaryPasswordResponse {
  user: ManagedUser;
  temporaryPassword: string;
}

/** An entry of the user-changes log ("יומן שינויים"). */
export interface UserAuditEntry {
  id: string;
  at: string;
  action: string;
  actor: { id: string; fullName: string } | null;
  target: { id: string; fullName: string } | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface UserAuditPage {
  items: UserAuditEntry[];
  /** Pass as ?before= to load older entries; null when there are no more. */
  nextCursor: string | null;
}
