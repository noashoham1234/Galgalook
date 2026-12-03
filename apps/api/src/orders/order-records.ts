import { ConflictException, NotFoundException } from '@nestjs/common';
import { deriveOrderStatus, isActiveOrder, ORDER_MESSAGES, type OrderStatus } from '@galgalook/shared';
import type { Prisma } from '../generated/prisma/client.ts';

/**
 * Decorator-free order helpers, shared by the orders service and the chair-requests service
 * (linking a request to its order when it is marked "הוזמן").
 */

type Tx = Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string | undefined | null): v is string => !!v && UUID.test(v);

/**
 * How many chairs were received from each order line. Receiving is Phase 5b: until then
 * nothing was received from any line, so every line counts 0.
 */
export function receivedByLine(lineIds: readonly string[]): Map<string, number> {
  return new Map(lineIds.map((id) => [id, 0]));
}

/** The derived status of an order row with its lines. */
export function orderStatusOf(order: { cancelledAt: Date | null; lines: ReadonlyArray<{ id: string; quantity: number }> }): OrderStatus {
  const received = receivedByLine(order.lines.map((l) => l.id));
  return deriveOrderStatus({
    cancelled: order.cancelledAt !== null,
    lines: order.lines.map((l) => ({ quantity: l.quantity, received: received.get(l.id) ?? 0 })),
  });
}

/**
 * The order a request is linked to when marked "הוזמן": it must exist and still wait for
 * chairs (פתוחה / התקבלה חלקית). Unknown → 404, cancelled / fully received → 409.
 */
export async function activeOrderForLink(tx: Tx, orderId: string) {
  const order = isUuid(orderId) ? await tx.order.findUnique({ where: { id: orderId }, include: { lines: { select: { id: true, quantity: true } } } }) : null;
  if (!order) throw new NotFoundException(ORDER_MESSAGES.notFound);
  if (!isActiveOrder(orderStatusOf(order))) throw new ConflictException(ORDER_MESSAGES.orderNotActive);
  return order;
}

/** "YYYY-MM-DD" ⇄ the DATE column (midnight UTC). */
export const dateOnlyToDb = (value: string): Date => new Date(`${value}T00:00:00Z`);
export const dateOnlyFromDb = (value: Date): string => value.toISOString().slice(0, 10);
