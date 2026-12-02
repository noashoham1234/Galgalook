import type { Prisma } from '../generated/prisma/client.ts';

/**
 * Repair records inside a transaction (decorator-free, shared by the repairs and
 * the assignments services). The chair row must already be locked by the caller.
 * Rule kept here: condition "in_repair" ⇔ exactly one open repair.
 */

type Tx = Prisma.TransactionClient;

export async function findOpenRepair(tx: Tx, wheelchairId: string) {
  return tx.repair.findFirst({ where: { wheelchairId, closedAt: null } });
}

/** Opens a repair and sets the chair "in repair" (an assignment, if any, stays). */
export async function openRepairRecord(
  tx: Tx,
  input: { wheelchairId: string; actorId: string | null; note: string | null; at: Date },
) {
  const repair = await tx.repair.create({
    data: { wheelchairId: input.wheelchairId, openedAt: input.at, openedById: input.actorId, faultNote: input.note },
  });
  await tx.wheelchair.update({ where: { id: input.wheelchairId }, data: { condition: 'in_repair' } });
  return repair;
}

/** Closes the open repair and sets the chair "ready". */
export async function closeRepairRecord(
  tx: Tx,
  input: { repairId: string; wheelchairId: string; actorId: string | null; at: Date },
) {
  await tx.repair.update({ where: { id: input.repairId }, data: { closedAt: input.at, closedById: input.actorId } });
  await tx.wheelchair.update({ where: { id: input.wheelchairId }, data: { condition: 'ready' } });
}

/**
 * A chair came back to storage (return / replacement / move) with the answer
 * "הכיסא תקין" or "צריך תיקון": keeps the repair records in step with it.
 * - needs repair and no open repair → open one (the note = what needs fixing);
 * - fine while a repair was open (an assigned chair in repair) → close it.
 */
export async function syncRepairWithCondition(
  tx: Tx,
  input: { wheelchairId: string; condition: 'ready' | 'in_repair'; actorId: string; note: string | null; at: Date },
) {
  const open = await findOpenRepair(tx, input.wheelchairId);
  if (input.condition === 'in_repair' && !open) {
    await openRepairRecord(tx, { wheelchairId: input.wheelchairId, actorId: input.actorId, note: input.note, at: input.at });
  } else if (input.condition === 'ready' && open) {
    await closeRepairRecord(tx, { repairId: open.id, wheelchairId: input.wheelchairId, actorId: input.actorId, at: input.at });
  }
}
