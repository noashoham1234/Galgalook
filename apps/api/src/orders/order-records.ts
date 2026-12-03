import { ConflictException, NotFoundException } from '@nestjs/common';
import { deriveOrderStatus, isActiveOrder, ORDER_MESSAGES, type OrderStatus } from '@galgalook/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.ts';

/**
 * Decorator-free order helpers, shared by the orders, receipts and chair-requests services.
 */

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string | undefined | null): v is string => !!v && UUID.test(v);

/** How many chairs were received from each order line (Phase 5b: the sum of its receipt lines). */
export async function receivedByLine(db: Db, lineIds: readonly string[]): Promise<Map<string, number>> {
  const received = new Map(lineIds.map((id) => [id, 0]));
  if (lineIds.length === 0) return received;
  const sums = await db.receiptLine.groupBy({ by: ['orderLineId'], where: { orderLineId: { in: [...lineIds] } }, _sum: { quantity: true } });
  for (const s of sums) if (s.orderLineId) received.set(s.orderLineId, s._sum.quantity ?? 0);
  return received;
}

/** The derived status of an order row with its lines, given the received counts. */
export function orderStatusOf(
  order: { cancelledAt: Date | null; lines: ReadonlyArray<{ id: string; quantity: number }> },
  received: ReadonlyMap<string, number>,
): OrderStatus {
  return deriveOrderStatus({
    cancelled: order.cancelledAt !== null,
    lines: order.lines.map((l) => ({ quantity: l.quantity, received: received.get(l.id) ?? 0 })),
  });
}

/** Loads the received counts and returns the status. */
export async function loadOrderStatus(db: Db, order: { cancelledAt: Date | null; lines: ReadonlyArray<{ id: string; quantity: number }> }) {
  return orderStatusOf(order, await receivedByLine(db, order.lines.map((l) => l.id)));
}

/**
 * The order a request is linked to when marked "הוזמן": it must exist and still wait for
 * chairs (פתוחה / התקבלה חלקית). Unknown → 404, cancelled / fully received → 409.
 */
export async function activeOrderForLink(tx: Tx, orderId: string) {
  const order = isUuid(orderId) ? await tx.order.findUnique({ where: { id: orderId }, include: { lines: { select: { id: true, quantity: true } } } }) : null;
  if (!order) throw new NotFoundException(ORDER_MESSAGES.notFound);
  if (!isActiveOrder(await loadOrderStatus(tx, order))) throw new ConflictException(ORDER_MESSAGES.orderNotActive);
  return order;
}

/** "YYYY-MM-DD" ⇄ the DATE column (midnight UTC). */
export const dateOnlyToDb = (value: string): Date => new Date(`${value}T00:00:00Z`);
export const dateOnlyFromDb = (value: Date): string => value.toISOString().slice(0, 10);
