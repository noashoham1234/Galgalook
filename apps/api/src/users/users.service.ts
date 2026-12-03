import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  alreadyResetMessage,
  DUPLICATE_USER_NAME_MESSAGE,
  REQUEST_ALREADY_HANDLED,
  normalizeLoginName,
  type ManagedUser,
  type TemporaryPasswordResponse,
  type UserAuditPage,
  type UserRole,
} from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import { hashPassword } from '../auth/password.ts';
import type { Prisma, User } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { generateTemporaryPassword } from './temporary-password.ts';
import { DEPARTMENT_UNKNOWN_MESSAGE, replaceUserDepartments } from './user-departments.ts';

export const USER_MESSAGES = {
  notFound: 'המשתמש לא נמצא.',
  nameTaken: DUPLICATE_USER_NAME_MESSAGE,
  selfRole: 'אי אפשר לשנות את התפקיד של עצמך.',
  selfDeactivate: 'אי אפשר להשבית את עצמך.',
  selfReset: 'כדי לשנות את הסיסמה שלך, השתמשו ב"החלפת סיסמה".',
  lastManager: 'חייב להישאר לפחות מנהל/ת פיזיותרפיה פעיל/ה אחד/ת.',
  departmentUnknown: DEPARTMENT_UNKNOWN_MESSAGE,
  deleteActive: 'אפשר למחוק רק משתמש/ת מושבת/ת. יש להשבית קודם.',
  selfDelete: 'אי אפשר למחוק את עצמך.',
} as const;

/** Actions shown in the user-changes log ("יומן שינויים"). */
export const USER_AUDIT_ACTIONS = [
  'user.bootstrap',
  'user.created',
  'user.updated',
  'user.deactivated',
  'user.reactivated',
  'user.deleted',
  'user.password_reset',
  'user.sessions_revoked',
  'auth.password_changed',
  'auth.logout_all',
  'auth.password_reset_requested',
  'auth.password_reset_request_handled',
] as const;

type Tx = Prisma.TransactionClient;


export interface UserListQuery {
  q?: string;
  role?: UserRole;
  status?: 'active' | 'inactive' | 'all';
}

const conflict = (message: string, path?: string) =>
  new ConflictException({ statusCode: 409, message, errors: path ? [{ path, message }] : [] });

export function toManagedUser(user: User & { departments?: Array<{ departmentId: string }> }, now = new Date()): ManagedUser {
  return {
    id: user.id,
    fullName: user.fullName,
    mobilePhone: user.mobilePhone,
    role: user.role as UserRole,
    departmentIds: (user.departments ?? []).map((d) => d.departmentId),
    active: user.active,
    mustChangePassword: user.mustChangePassword,
    locked: !!user.lockedUntil && user.lockedUntil > now,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

/** Ends every open session of a user (all devices). Returns how many were ended. */
export async function revokeAllSessions(tx: Tx, userId: string, reason: string): Promise<number> {
  const { count } = await tx.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: reason },
  });
  return count;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * User changes run one at a time (advisory lock), so two administrators can
   * never together remove the last active physio manager.
   */
  private serialized<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:users'))`;
      return work(tx);
    });
  }

  /** The list view with "המחלקות שלי" (read after the change). */
  private async managed(user: User): Promise<ManagedUser> {
    const departments = await this.prisma.userDepartment.findMany({ where: { userId: user.id }, select: { departmentId: true } });
    return toManagedUser({ ...user, departments });
  }

  /**
   * Replaces "המחלקות שלי" of a user (only active departments; unknown ids are refused).
   * Returns the names before / after for the audit log, or null when nothing changed.
   */
  private async findOrThrow(tx: Tx, id: string): Promise<User> {
    const user = await tx.user.findUnique({ where: { id } });
    // A deleted user is gone for user management (the row stays for the history).
    if (!user || user.deletedAt) throw new NotFoundException(USER_MESSAGES.notFound);
    return user;
  }

  /** Throws if `user` is the last active physio manager. */
  private async assertNotLastManager(tx: Tx, user: User) {
    if (user.role !== 'physio_manager' || !user.active) return;
    const others = await tx.user.count({ where: { role: 'physio_manager', active: true, id: { not: user.id } } });
    if (others === 0) throw conflict(USER_MESSAGES.lastManager);
  }

  async list(query: UserListQuery): Promise<ManagedUser[]> {
    const q = query.q?.trim();
    const status = query.status ?? 'all';
    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(query.role ? { role: query.role } : {}),
        ...(status === 'all' ? {} : { active: status === 'active' }),
        ...(q
          ? {
              OR: [
                { fullName: { contains: q, mode: 'insensitive' } },
                { loginName: { contains: normalizeLoginName(q) } },
              ],
            }
          : {}),
      },
      orderBy: [{ active: 'desc' }, { fullName: 'asc' }],
      include: { departments: { select: { departmentId: true } } },
    });
    const now = new Date();
    return users.map((u) => toManagedUser(u, now));
  }

  /** The full name is also the login name, so it must be unique (ignoring spaces and case). */
  private async assertNameFree(tx: Tx, fullName: string, exceptId?: string) {
    const other = await tx.user.findUnique({ where: { loginName: normalizeLoginName(fullName) } });
    if (other && other.id !== exceptId) throw conflict(USER_MESSAGES.nameTaken, 'fullName');
  }

  async create(
    actorId: string,
    input: { fullName: string; role: UserRole; mobilePhone: string | null; departmentIds?: string[] },
  ): Promise<TemporaryPasswordResponse> {
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    const user = await this.serialized(async (tx) => {
      await this.assertNameFree(tx, input.fullName);
      const created = await tx.user.create({
        data: {
          fullName: input.fullName,
          loginName: normalizeLoginName(input.fullName),
          mobilePhone: input.mobilePhone,
          role: input.role,
          passwordHash,
          mustChangePassword: true,
        },
      });
      await writeAudit(tx, {
        actorId,
        action: 'user.created',
        entityType: 'user',
        entityId: created.id,
        targetUserId: created.id,
        after: { fullName: created.fullName, role: created.role, ...(created.mobilePhone ? { mobilePhone: created.mobilePhone } : {}) },
      });
      const departments = await replaceUserDepartments(tx, created.id, input.departmentIds ?? []);
      if (departments) {
        await writeAudit(tx, { actorId, action: 'user.updated', entityType: 'user', entityId: created.id, targetUserId: created.id, before: { departments: [] }, after: { departments: departments.after } });
      }
      return created;
    });
    return { user: await this.managed(user), temporaryPassword };
  }

  async update(
    actorId: string,
    id: string,
    input: { fullName?: string; role?: UserRole; mobilePhone?: string | null; departmentIds?: string[] },
  ): Promise<ManagedUser> {
    const user = await this.serialized(async (tx) => {
      const current = await this.findOrThrow(tx, id);
      const roleChanges = input.role !== undefined && input.role !== current.role;
      if (roleChanges && id === actorId) throw conflict(USER_MESSAGES.selfRole, 'role');
      if (roleChanges) await this.assertNotLastManager(tx, current);

      const data: Prisma.UserUpdateInput = {};
      const before: Record<string, string | string[] | null> = {};
      const after: Record<string, string | string[] | null> = {};
      if (input.fullName !== undefined && input.fullName !== current.fullName) {
        await this.assertNameFree(tx, input.fullName, id);
        data.fullName = input.fullName;
        data.loginName = normalizeLoginName(input.fullName);
        before.fullName = current.fullName;
        after.fullName = input.fullName;
      }
      if (input.mobilePhone !== undefined && input.mobilePhone !== current.mobilePhone) {
        data.mobilePhone = input.mobilePhone;
        before.mobilePhone = current.mobilePhone;
        after.mobilePhone = input.mobilePhone;
      }
      if (roleChanges) {
        data.role = input.role;
        before.role = current.role;
        after.role = input.role!;
      }
      const departments = input.departmentIds !== undefined ? await replaceUserDepartments(tx, id, input.departmentIds) : null;
      if (departments) {
        before.departments = departments.before;
        after.departments = departments.after;
      }
      if (Object.keys(before).length === 0) return current;

      const saved = Object.keys(data).length ? await tx.user.update({ where: { id }, data }) : current;
      await writeAudit(tx, { actorId, action: 'user.updated', entityType: 'user', entityId: id, targetUserId: id, before, after });
      return saved;
    });
    return this.managed(user);
  }

  /** Deactivates (never deletes) and logs the user out everywhere. */
  async deactivate(actorId: string, id: string): Promise<ManagedUser> {
    const user = await this.serialized(async (tx) => {
      const current = await this.findOrThrow(tx, id);
      if (id === actorId) throw conflict(USER_MESSAGES.selfDeactivate);
      if (!current.active) return current;
      await this.assertNotLastManager(tx, current);
      const saved = await tx.user.update({ where: { id }, data: { active: false } });
      const sessions = await revokeAllSessions(tx, id, 'user_deactivated');
      await writeAudit(tx, {
        actorId,
        action: 'user.deactivated',
        entityType: 'user',
        entityId: id,
        targetUserId: id,
        before: { active: true },
        after: { active: false, sessionsEnded: sessions },
      });
      return saved;
    });
    return this.managed(user);
  }

  async reactivate(actorId: string, id: string): Promise<ManagedUser> {
    const user = await this.serialized(async (tx) => {
      const current = await this.findOrThrow(tx, id);
      if (current.active) return current;
      const saved = await tx.user.update({ where: { id }, data: { active: true, failedLoginCount: 0, lockedUntil: null } });
      await writeAudit(tx, {
        actorId,
        action: 'user.reactivated',
        entityType: 'user',
        entityId: id,
        targetUserId: id,
        before: { active: false },
        after: { active: true },
      });
      return saved;
    });
    return this.managed(user);
  }

  /**
   * "מחיקה" (after the 4R review): only a deactivated user, never oneself. The row stays (the
   * history and the audit log keep the name); the user disappears from the list and cannot log
   * in – the login name is freed (a new user may get the same name). Audited with who deleted.
   */
  async remove(actorId: string, id: string): Promise<{ ok: true }> {
    await this.serialized(async (tx) => {
      const current = await this.findOrThrow(tx, id);
      if (id === actorId) throw conflict(USER_MESSAGES.selfDelete);
      if (current.active) throw conflict(USER_MESSAGES.deleteActive);
      const at = new Date();
      await tx.user.update({
        where: { id },
        data: { deletedAt: at, deletedById: actorId, loginName: `deleted:${id}`, mobilePhone: null },
      });
      await revokeAllSessions(tx, id, 'user_deleted');
      await writeAudit(tx, {
        actorId,
        action: 'user.deleted',
        entityType: 'user',
        entityId: id,
        targetUserId: id,
        before: { fullName: current.fullName, role: current.role },
        after: { deleted: true },
      });
    });
    return { ok: true };
  }

  /** New temporary password (shown once), must be changed at next login; ends all sessions; unlocks. */
  /**
   * Resets a password. `requestId`: the bell request the manager acted on – if
   * another manager already handled it, nothing is reset (409 with who and when).
   * Every open "שכחתי סיסמה" request about the user is then handled for all
   * managers (it disappears from their bells) and the handling is audited.
   */
  async resetPassword(actorId: string, id: string, requestId?: string): Promise<TemporaryPasswordResponse> {
    if (id === actorId) throw conflict(USER_MESSAGES.selfReset);
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    const user = await this.serialized(async (tx) => {
      await this.findOrThrow(tx, id);
      if (requestId && /^[0-9a-f-]{36}$/i.test(requestId)) {
        const request = await tx.notification.findFirst({
          where: { id: requestId, subjectUserId: id },
          include: { resolvedBy: { select: { fullName: true } } },
        });
        if (request?.resolvedAt) {
          throw new ConflictException({
            statusCode: 409,
            code: REQUEST_ALREADY_HANDLED,
            message: alreadyResetMessage(request.resolvedBy?.fullName ?? 'מנהל/ת', request.resolvedAt),
          });
        }
      }
      const saved = await tx.user.update({
        where: { id },
        data: { passwordHash, mustChangePassword: true, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null },
      });
      const sessions = await revokeAllSessions(tx, id, 'password_reset');
      // The "שכחתי סיסמה" requests about this user are handled now (for every manager).
      const now = new Date();
      const handled = await tx.notification.updateMany({
        where: { subjectUserId: id, kind: 'password_reset_request', resolvedAt: null },
        data: { resolvedAt: now, resolvedById: actorId, readAt: now },
      });
      if (handled.count > 0) {
        await writeAudit(tx, {
          actorId,
          action: 'auth.password_reset_request_handled',
          entityType: 'user',
          entityId: id,
          targetUserId: id,
          after: { notificationsClosed: handled.count },
        });
      }
      await writeAudit(tx, {
        actorId,
        action: 'user.password_reset',
        entityType: 'user',
        entityId: id,
        targetUserId: id,
        // Never the password itself.
        after: { mustChangePassword: true, sessionsEnded: sessions },
      });
      return saved;
    });
    return { user: await this.managed(user), temporaryPassword };
  }

  /** "ניתוק מכל המכשירים" for another user. */
  async revokeSessions(actorId: string, id: string): Promise<{ sessionsEnded: number }> {
    return this.serialized(async (tx) => {
      await this.findOrThrow(tx, id);
      const sessions = await revokeAllSessions(tx, id, 'revoked_by_admin');
      await writeAudit(tx, {
        actorId,
        action: 'user.sessions_revoked',
        entityType: 'user',
        entityId: id,
        targetUserId: id,
        after: { sessionsEnded: sessions },
      });
      return { sessionsEnded: sessions };
    });
  }

  /** The user-changes log, newest first, 50 at a time. Optionally for one user. */
  async audit(options: { userId?: string; before?: string }): Promise<UserAuditPage> {
    const limit = 50;
    const before = options.before ? new Date(options.before) : undefined;
    const rows = await this.prisma.auditLog.findMany({
      where: {
        action: { in: [...USER_AUDIT_ACTIONS] },
        ...(options.userId ? { targetUserId: options.userId } : {}),
        ...(before && !Number.isNaN(before.getTime()) ? { at: { lt: before } } : {}),
      },
      include: {
        actor: { select: { id: true, fullName: true } },
        targetUser: { select: { id: true, fullName: true } },
      },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    return {
      items: page.map((r) => ({
        id: r.id,
        at: r.at.toISOString(),
        action: r.action,
        actor: r.actor,
        target: r.targetUser,
        before: (r.before as Record<string, unknown> | null) ?? null,
        after: (r.after as Record<string, unknown> | null) ?? null,
      })),
      nextCursor: rows.length > limit ? page[page.length - 1]!.at.toISOString() : null,
    };
  }
}

