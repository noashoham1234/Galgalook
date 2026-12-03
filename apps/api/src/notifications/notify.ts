import { PERMISSIONS, type ChairRequestStatus } from '@galgalook/shared';
import type { Prisma } from '../generated/prisma/client.ts';

/**
 * Bell notifications written inside the transaction of the change itself
 * (decorator-free; used by the requests, assignments, repairs and chairs
 * services). If the change fails, no notification is sent.
 */

type Tx = Prisma.TransactionClient;

/** "chair_request_status": to the requester – unless they changed it themselves. */
export async function notifyRequestStatus(
  tx: Tx,
  request: { id: string; requestedById: string },
  status: ChairRequestStatus,
  actorId: string,
) {
  if (request.requestedById === actorId) return;
  await tx.notification.create({
    data: { userId: request.requestedById, kind: 'chair_request_status', subjectUserId: actorId, chairRequestId: request.id, requestStatus: status },
  });
}

/**
 * "matching_chair" (decided 2026-11-26): when a chair BECOMES available
 * (returned fine, repair finished, a new chair added), every active request
 * (open / ordered) for exactly its model + seat size of a patient still in the
 * institution is notified – to its requester and to every active physio
 * manager: one notification per person per chair (their most urgent / oldest request). Nothing is assigned automatically. Call it after
 * the chair's new state was written, in the same transaction.
 */
export async function notifyMatchingChair(tx: Tx, wheelchairId: string, options: { exceptRequestIds?: ReadonlySet<string> } = {}) {
  const chair = await tx.wheelchair.findUnique({
    where: { id: wheelchairId },
    select: { id: true, lifecycle: true, condition: true, modelId: true, seatSizeId: true, assignments: { where: { endedAt: null }, select: { id: true } } },
  });
  if (!chair || chair.lifecycle !== 'active' || chair.condition !== 'ready' || chair.assignments.length > 0) return;
  const requests = await tx.chairRequest.findMany({
    where: {
      status: { in: ['open', 'ordered'] },
      modelId: chair.modelId,
      seatSizeId: chair.seatSizeId,
      patient: { active: true },
      // Requests already told "הכיסא שהוזמן הגיע" for this receiving (Phase 5b).
      ...(options.exceptRequestIds?.size ? { id: { notIn: [...options.exceptRequestIds] } } : {}),
    },
    select: { id: true, requestedById: true, requestedBy: { select: { active: true } } },
    orderBy: [{ urgency: 'desc' }, { createdAt: 'asc' }],
  });
  if (requests.length === 0) return;
  // Everyone who handles requests (physio manager, and management since 2026-12-02).
  const managers = await tx.user.findMany({ where: { active: true, role: { in: [...PERMISSIONS['requests.manage']] } }, select: { id: true } });
  // ONE notification per person per chair: about the first request in the order above
  // (most urgent first, then the oldest) – the requester's own, or for a manager the first of all.
  const data: Prisma.NotificationCreateManyInput[] = [];
  const told = new Set<string>();
  const tell = (userId: string, requestId: string) => {
    if (told.has(userId)) return;
    told.add(userId);
    data.push({ userId, kind: 'matching_chair', chairRequestId: requestId, wheelchairId: chair.id });
  };
  for (const r of requests) {
    // A deactivated requester gets nothing; the managers still do.
    if (r.requestedBy.active) tell(r.requestedById, r.id);
    for (const m of managers) tell(m.id, r.id);
  }
  await tx.notification.createMany({ data });
}

/**
 * "ordered_chair_arrived" (Phase 5b, user decision 2026-12-03): chairs were received for an order;
 * every request linked to that order, still "הוזמן", for exactly the received model + size (patient
 * in the institution) – its requester is told, with one of the new chairs (request i → chair i,
 * most urgent / oldest first). The request stays "הוזמן". Returns the ids of the requests told,
 * so the "כיסא מתאים התפנה" notice of the same chairs can skip them.
 */
export async function notifyOrderedChairArrived(
  tx: Tx,
  input: { orderId: string; modelId: string; seatSizeId: string; chairIds: readonly string[] },
): Promise<Set<string>> {
  const told = new Set<string>();
  if (input.chairIds.length === 0) return told;
  const requests = await tx.chairRequest.findMany({
    where: { orderId: input.orderId, status: 'ordered', modelId: input.modelId, seatSizeId: input.seatSizeId, patient: { active: true } },
    select: { id: true, requestedById: true, requestedBy: { select: { active: true } } },
    orderBy: [{ urgency: 'desc' }, { createdAt: 'asc' }],
  });
  const data: Prisma.NotificationCreateManyInput[] = [];
  requests.forEach((r, i) => {
    told.add(r.id);
    if (r.requestedBy.active) {
      data.push({ userId: r.requestedById, kind: 'ordered_chair_arrived', chairRequestId: r.id, wheelchairId: input.chairIds[i % input.chairIds.length]! });
    }
  });
  if (data.length) await tx.notification.createMany({ data });
  return told;
}
