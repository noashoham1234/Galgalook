import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.ts';

type Tx = Prisma.TransactionClient;
/** Shown when a department is unknown or inactive. */
export const DEPARTMENT_UNKNOWN_MESSAGE = 'יש לבחור מחלקות פעילות מהרשימה.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "המחלקות שלי" (stars, 2026-12-02): replaces the user's departments with `ids`
 * (active departments only). Returns the names before / after for the audit log,
 * or null when nothing changed. Used by user management (the manager sets them)
 * and by the physiotherapist starring departments themselves.
 */
export async function replaceUserDepartments(tx: Tx, userId: string, ids: string[]): Promise<{ before: string[]; after: string[] } | null> {
  const wanted = [...new Set(ids)];
  const found = wanted.length
    ? await tx.department.findMany({ where: { id: { in: wanted.filter((id) => UUID.test(id)) }, active: true }, select: { id: true } })
    : [];
  if (found.length !== wanted.length) {
    throw new BadRequestException({ statusCode: 400, message: DEPARTMENT_UNKNOWN_MESSAGE, errors: [{ path: 'departmentIds', message: DEPARTMENT_UNKNOWN_MESSAGE }] });
  }
  const current = await tx.userDepartment.findMany({ where: { userId }, include: { department: { select: { name: true } } } });
  const currentIds = new Set(current.map((c) => c.departmentId));
  if (currentIds.size === wanted.length && wanted.every((id) => currentIds.has(id))) return null;
  await tx.userDepartment.deleteMany({ where: { userId, departmentId: { notIn: wanted } } });
  await tx.userDepartment.createMany({ data: wanted.filter((id) => !currentIds.has(id)).map((departmentId) => ({ userId, departmentId })) });
  const names = await tx.department.findMany({ where: { id: { in: wanted } }, select: { name: true }, orderBy: { sortOrder: 'asc' } });
  return { before: current.map((c) => c.department.name).sort((a, b) => a.localeCompare(b, 'he')), after: names.map((n) => n.name) };
}
