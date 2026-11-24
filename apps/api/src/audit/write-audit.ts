import type { Prisma, PrismaClient } from '../generated/prisma/client.ts';

/** Anything that can write rows: the client itself or a transaction. */
export type DbWriter = Pick<PrismaClient, 'auditLog'> | Prisma.TransactionClient;

export interface AuditEntry {
  /** The user who did it; null for the system or a setup script. */
  actorId: string | null;
  /** e.g. "auth.login", "user.bootstrap". */
  action: string;
  entityType: string;
  entityId?: string | null;
  /** The user affected (for user/permission changes and auth events). */
  targetUserId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

/** Writes the audit log. Never store passwords, tokens or medical details here. */
export function writeAudit(db: DbWriter, entry: AuditEntry) {
  return db.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      targetUserId: entry.targetUserId ?? null,
      before: entry.before,
      after: entry.after,
    },
  });
}
