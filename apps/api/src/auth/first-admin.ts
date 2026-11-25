import { firstAdminSchema, normalizeLoginName, type AuthUser, type FirstAdminInput } from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import type { PrismaClient } from '../generated/prisma/client.ts';
import { toAuthUser } from './auth-user.ts';
import { hashPassword } from './password.ts';

export class FirstAdminExistsError extends Error {
  constructor() {
    super('Users already exist – the first-admin setup can only run on an empty user table.');
    this.name = 'FirstAdminExistsError';
  }
}

/**
 * Creates the very first user as physio manager. Works only while there are no
 * users at all, so it cannot be used later to add an administrator. The password
 * is typed by the person at setup time and stored only as an argon2id hash.
 */
export async function createFirstAdmin(prisma: PrismaClient, input: FirstAdminInput): Promise<AuthUser> {
  const data = firstAdminSchema.parse(input);
  const passwordHash = await hashPassword(data.password);
  return prisma.$transaction(async (tx) => {
    // Serialize concurrent runs, then check the table is still empty.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:first-admin'))`;
    if ((await tx.user.count()) > 0) throw new FirstAdminExistsError();
    const user = await tx.user.create({
      data: { loginName: normalizeLoginName(data.fullName), fullName: data.fullName, role: 'physio_manager', passwordHash },
    });
    await writeAudit(tx, {
      actorId: null,
      action: 'user.bootstrap',
      entityType: 'user',
      entityId: user.id,
      targetUserId: user.id,
      after: { fullName: user.fullName, role: user.role },
    });
    return toAuthUser(user);
  });
}
