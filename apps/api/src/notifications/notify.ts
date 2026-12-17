import { ConflictException } from '@nestjs/common';
import { ACTIVE_REQUEST_STATUSES, PERMISSIONS, REQUEST_MESSAGES, type ChairRequestStatus } from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import { isUuid } from '../common/uuid.ts';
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
export async function notifyMatchingChair(tx: Tx, wheelchairId: string) {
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
 * "new_chair_request" (2026-12-08): a request was sent – to everyone who handles requests (physio manager,
 * management), except the one who sent it. `subject` = the requester.
 */
export async function notifyNewRequest(tx: Tx, request: { id: string; requestedById: string }) {
  const handlers = await tx.user.findMany({
    where: { active: true, deletedAt: null, role: { in: [...PERMISSIONS['requests.manage']] }, id: { not: request.requestedById } },
    select: { id: true },
  });
  if (handlers.length === 0) return;
  await tx.notification.createMany({
    data: handlers.map((h) => ({ userId: h.id, kind: 'new_chair_request', subjectUserId: request.requestedById, chairRequestId: request.id })),
  });
}

/**
 * New chairs (by hand, a scanned document, a CSV file or the single-chair form): the person who adds
 * them chose which waiting requests they answer (2026-12-17 – before it was automatic for "הוזמן"
 * requests). Each chosen request takes one new chair of exactly its model + size and becomes "התקבל"
 * (audited, `via: 'addition'`); its requester gets "הכיסא שביקשת הגיע" with that chair. Chairs left
 * over tell the other waiting requests "כיסא מתאים התפנה" (one notice per model + size). A chosen
 * request that is no longer waiting, or has no chair, refuses the whole addition.
 * Returns how many requests were marked "התקבל".
 */
export async function receiveRequestsForNewChairs(
  tx: Tx,
  chairs: ReadonlyArray<{ id: string; modelId: string; seatSizeId: string }>,
  requestIds: readonly string[],
  actorId: string,
  at: Date,
): Promise<number> {
  const ids = [...new Set(requestIds)];
  if (!ids.every(isUuid)) throw new ConflictException(REQUEST_MESSAGES.notWaiting);
  // Locked in id order, so two additions at the same moment never take the same request.
  for (const id of [...ids].sort()) await tx.$queryRaw`SELECT id FROM chair_requests WHERE id = ${id}::uuid FOR UPDATE`;
  const requests = await tx.chairRequest.findMany({
    where: { id: { in: ids }, status: { in: [...ACTIVE_REQUEST_STATUSES] }, patient: { active: true } },
    select: { id: true, status: true, modelId: true, seatSizeId: true, requestedById: true, requestedBy: { select: { active: true } } },
    orderBy: [{ urgency: 'desc' }, { createdAt: 'asc' }],
  });
  if (requests.length !== ids.length) throw new ConflictException(REQUEST_MESSAGES.notWaiting);

  const free = new Map<string, string[]>();
  for (const c of chairs) {
    const key = `${c.modelId}|${c.seatSizeId}`;
    free.set(key, [...(free.get(key) ?? []), c.id]);
  }
  for (const r of requests) {
    const wheelchairId = free.get(`${r.modelId}|${r.seatSizeId}`)?.shift();
    if (!wheelchairId) throw new ConflictException(REQUEST_MESSAGES.noChairForRequest);
    await tx.chairRequest.update({ where: { id: r.id }, data: { status: 'received', statusChangedAt: at, statusChangedById: actorId } });
    await writeAudit(tx, {
      actorId,
      action: 'chair_request.status_changed',
      entityType: 'chair_request',
      entityId: r.id,
      before: { status: r.status },
      after: { status: 'received', via: 'addition', wheelchairId },
    });
    if (r.requestedBy.active) await tx.notification.create({ data: { userId: r.requestedById, kind: 'requested_chair_arrived', chairRequestId: r.id, wheelchairId } });
  }
  for (const [leftover] of free.values()) if (leftover) await notifyMatchingChair(tx, leftover);
  const received = requests.length;
  return received;
}
