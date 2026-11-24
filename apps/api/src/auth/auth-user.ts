import type { AuthUser, UserRole } from '@galgalook/shared';
import type { User } from '../generated/prisma/client.ts';

/** The public view of a user (never includes the password hash). */
export function toAuthUser(user: Pick<User, 'id' | 'username' | 'fullName' | 'role' | 'mustChangePassword'>): AuthUser {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role as UserRole,
    mustChangePassword: user.mustChangePassword,
  };
}
