import type { AuthUser, UserRole } from '@galgalook/shared';
import type { User } from '../generated/prisma/client.ts';

/** The public view of a user (never includes the password hash). */
export function toAuthUser(user: Pick<User, 'id' | 'fullName' | 'role' | 'mustChangePassword'>, departmentIds: string[] = []): AuthUser {
  return {
    id: user.id,
    fullName: user.fullName,
    role: user.role as UserRole,
    mustChangePassword: user.mustChangePassword,
    departmentIds,
  };
}
