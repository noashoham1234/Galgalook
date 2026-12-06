import { isActiveOrder } from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { notifyRequestStatus } from '../notifications/notify.ts';
import { loadOrderStatus } from './order-records.ts';

/**
 * Requests marked "הוזמן" automatically by orders (user decision 2026-12-06). Decorator-free; every
 * function runs inside the caller's transaction and takes one advisory lock, so two saves never
 * link the same request twice.
 *
 * Per order and per model + size: the order has room for N requests (N = its quantity of that model +
 * size). Linked requests that are "הוזמן" or already "התקבל" use a place; a cancelled one frees it.
 * - Saving an order fills free places with OPEN requests (not linked to any order, patient in the
 *   institution) – most urgent first, then the oldest – and marks them "הוזמן".
 * - A smaller quantity (or a removed model) returns the least urgent extra "הוזמן" requests to "פתוחה".
 * - Cancelling the order returns all its "הוזמן" requests to "פתוחה".
 * - A new request is linked to the oldest active order of its model + size that still has room.
 * - A linked request that is cancelled frees its place for the next open request.
 * Every change notifies the requester (unless they did it) and is audited (`via: 'order'`).
 */

type Tx = Prisma.TransactionClient;

export interface LinkChanges {
  linked: number;
  released: number;
}

const key = (modelId: string, seatSizeId: string) => `${modelId}|${seatSizeId}`;
const lock = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:order-requests'))`;
const USED = ['ordered', 'received'] as const;

async function link(tx: Tx, requestId: string, requestedById: string, order: { id: string; orderNumber: number }, actorId: string): Promise<boolean> {
  const at = new Date();
  // Only while still open and unlinked (a manual change at the same moment wins).
  const { count } = await tx.chairRequest.updateMany({
    where: { id: requestId, status: 'open', orderId: null },
    data: { status: 'ordered', orderId: order.id, orderedAt: at, statusChangedAt: at, statusChangedById: actorId },
  });
  if (count === 0) return false;
  await notifyRequestStatus(tx, { id: requestId, requestedById }, 'ordered', actorId);
  await writeAudit(tx, {
    actorId,
    action: 'chair_request.status_changed',
    entityType: 'chair_request',
    entityId: requestId,
    before: { status: 'open' },
    after: { status: 'ordered', orderId: order.id, orderNumber: order.orderNumber, via: 'order' },
  });
  return true;
}

/** Back to "פתוחה" (an open request carries no status-change fields and no order – SQL rules). */
async function release(
  tx: Tx,
  requestId: string,
  requestedById: string,
  order: { id: string; orderNumber: number },
  actorId: string,
  reason: 'order_cancelled' | 'order_reduced',
): Promise<boolean> {
  const { count } = await tx.chairRequest.updateMany({
    where: { id: requestId, status: 'ordered', orderId: order.id },
    data: { status: 'open', orderId: null, orderedAt: null, statusChangedAt: null, statusChangedById: null },
  });
  if (count === 0) return false;
  await notifyRequestStatus(tx, { id: requestId, requestedById }, 'open', actorId);
  await writeAudit(tx, {
    actorId,
    action: 'chair_request.status_changed',
    entityType: 'chair_request',
    entityId: requestId,
    before: { status: 'ordered', orderId: order.id, orderNumber: order.orderNumber },
    after: { status: 'open', via: 'order', reason },
  });
  return true;
}

/**
 * Brings the order's linked requests in line with its quantities. `previousKeys` = the model + size
 * pairs the order had before an edit (so a removed model releases its requests).
 */
export async function syncOrderRequests(tx: Tx, orderId: string, actorId: string, previousKeys: Iterable<string> = []): Promise<LinkChanges> {
  await lock(tx);
  const changes: LinkChanges = { linked: 0, released: 0 };
  const order = await tx.order.findUnique({ where: { id: orderId }, include: { lines: true } });
  if (!order || order.cancelledAt) return changes;
  const room = new Map<string, { modelId: string; seatSizeId: string; quantity: number }>();
  for (const l of order.lines) {
    const k = key(l.modelId, l.seatSizeId);
    const r = room.get(k) ?? { modelId: l.modelId, seatSizeId: l.seatSizeId, quantity: 0 };
    r.quantity += l.quantity;
    room.set(k, r);
  }
  for (const k of previousKeys) {
    if (!room.has(k)) {
      const [modelId, seatSizeId] = k.split('|') as [string, string];
      room.set(k, { modelId, seatSizeId, quantity: 0 });
    }
  }
  const fill = isActiveOrder(await loadOrderStatus(tx, order));
  for (const { modelId, seatSizeId, quantity } of room.values()) {
    const linked = await tx.chairRequest.findMany({
      where: { orderId, modelId, seatSizeId, status: { in: [...USED] } },
      orderBy: [{ urgency: 'desc' }, { createdAt: 'asc' }],
      select: { id: true, status: true, requestedById: true },
    });
    if (linked.length > quantity) {
      // The least urgent (then the newest) extra requests go back – never one that already got its chair.
      const extra = linked.filter((r) => r.status === 'ordered').reverse().slice(0, linked.length - quantity);
      for (const r of extra) if (await release(tx, r.id, r.requestedById, order, actorId, 'order_reduced')) changes.released++;
    } else if (linked.length < quantity && fill) {
      const open = await tx.chairRequest.findMany({
        where: { status: 'open', orderId: null, modelId, seatSizeId, patient: { active: true } },
        orderBy: [{ urgency: 'desc' }, { createdAt: 'asc' }],
        take: quantity - linked.length,
        select: { id: true, requestedById: true },
      });
      for (const r of open) if (await link(tx, r.id, r.requestedById, order, actorId)) changes.linked++;
    }
  }
  return changes;
}

/** "ביטול הזמנה": every "הוזמן" request of the order goes back to "פתוחה" (those already received stay). */
export async function releaseOrderRequests(tx: Tx, order: { id: string; orderNumber: number }, actorId: string): Promise<number> {
  await lock(tx);
  const linked = await tx.chairRequest.findMany({ where: { orderId: order.id, status: 'ordered' }, select: { id: true, requestedById: true } });
  let released = 0;
  for (const r of linked) if (await release(tx, r.id, r.requestedById, order, actorId, 'order_cancelled')) released++;
  return released;
}

/**
 * A new request: linked to the oldest active order of exactly its model + size that still has room.
 * Returns the order, or null when there is none.
 */
export async function linkNewRequest(tx: Tx, requestId: string, actorId: string): Promise<{ id: string; orderNumber: number } | null> {
  await lock(tx);
  const request = await tx.chairRequest.findUnique({ where: { id: requestId } });
  if (!request || request.status !== 'open' || request.orderId) return null;
  const orders = await tx.order.findMany({
    where: { cancelledAt: null, lines: { some: { modelId: request.modelId, seatSizeId: request.seatSizeId } } },
    include: { lines: true },
    orderBy: [{ orderedOn: 'asc' }, { orderNumber: 'asc' }],
  });
  for (const order of orders) {
    if (!isActiveOrder(await loadOrderStatus(tx, order))) continue;
    const quantity = order.lines.filter((l) => l.modelId === request.modelId && l.seatSizeId === request.seatSizeId).reduce((s, l) => s + l.quantity, 0);
    const used = await tx.chairRequest.count({ where: { orderId: order.id, modelId: request.modelId, seatSizeId: request.seatSizeId, status: { in: [...USED] } } });
    if (used < quantity && (await link(tx, request.id, request.requestedById, order, actorId))) return { id: order.id, orderNumber: order.orderNumber };
  }
  return null;
}

/** The model + size pairs of an order's lines (to pass as `previousKeys` before an edit). */
export const lineKeys = (lines: ReadonlyArray<{ modelId: string; seatSizeId: string }>): Set<string> => new Set(lines.map((l) => key(l.modelId, l.seatSizeId)));
