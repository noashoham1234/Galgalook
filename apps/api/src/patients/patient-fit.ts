import type { Prisma } from '../generated/prisma/client.ts';

/**
 * "מתאים ל…" ("one door", 2026-12-09) – decorator-free, used by every flow that assigns a chair.
 * While a patient has nothing set (neither model nor seat size), the chair they get (their own –
 * never a temporary one) fills both. Suggestions only: nothing is ever refused because of it. The
 * assignment itself is audited; this follows from it.
 */
export async function fillFitFromChair(tx: Prisma.TransactionClient, patientId: string, wheelchairId: string): Promise<void> {
  const chair = await tx.wheelchair.findUnique({ where: { id: wheelchairId }, select: { modelId: true, seatSizeId: true } });
  if (!chair) return;
  await tx.patient.updateMany({
    where: { id: patientId, fitModelId: null, fitSeatSizeId: null },
    data: { fitModelId: chair.modelId, fitSeatSizeId: chair.seatSizeId },
  });
}
