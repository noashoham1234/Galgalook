import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ACTIVE_REQUEST_STATUSES,
  can,
  formatPatientName,
  formatPrice,
  formatSeatSize,
  isActiveOrder,
  ORDER_MESSAGES,
  orderTotalPrice,
  SUPPLIER_MESSAGES,
  type LastPrice,
  type OrderQuery,
  type OrderSaveResult,
  type OrderView,
  type ReceiptFileType,
  type SupplierView,
  type UserRole,
} from '@galgalook/shared';
import type { z } from 'zod';
import type { cancelOrderSchema, orderFormSchema, supplierFormSchema, updateSupplierSchema } from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import type { AuthContext } from '../auth/decorators.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { dateOnlyFromDb, dateOnlyToDb, isUuid, loadOrderStatus, orderStatusOf, receivedByLine } from './order-records.ts';
import { lineKeys, releaseOrderRequests, syncOrderRequests, type LinkChanges } from './request-links.ts';
import { decodeReceiptFile, storeReceiptFile } from '../receipt-scan/document-files.ts';

type Tx = Prisma.TransactionClient;
type SupplierInput = z.output<typeof supplierFormSchema>;
type SupplierPatch = z.output<typeof updateSupplierSchema>;
type OrderInput = z.output<typeof orderFormSchema>;
type CancelInput = z.output<typeof cancelOrderSchema>;

const fieldError = (path: string, message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ path, message }] });
const nameTaken = () =>
  new ConflictException({ statusCode: 409, message: SUPPLIER_MESSAGES.nameTaken, errors: [{ path: 'name', message: SUPPLIER_MESSAGES.nameTaken }] });

const orderInclude = {
  supplier: { select: { id: true, name: true, active: true } },
  createdBy: { select: { fullName: true } },
  cancelledBy: { select: { fullName: true } },
  lines: { include: { model: { select: { name: true } }, seatSize: true }, orderBy: { sortOrder: 'asc' } },
  chairRequests: { include: { patient: { include: { department: true } }, model: { select: { name: true } }, seatSize: true } },
  receipts: {
    include: {
      storageLocation: { select: { name: true } },
      lines: { select: { quantity: true } },
      documents: { select: { id: true, mimeType: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
    },
    orderBy: { receiptNumber: 'asc' },
  },
  documents: { select: { id: true, mimeType: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.OrderInclude;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

const priceOf = (value: Prisma.Decimal | null): number | null => (value === null ? null : Number(value.toString()));

/** A line as one readable text for the audit log: "TIS · 45X40 × 3 · ₪250". */
function lineText(line: { model: string; size: string; quantity: number; unitPrice: number | null }): string {
  return [`${line.model} · ${line.size} × ${line.quantity}`, line.unitPrice !== null ? formatPrice(line.unitPrice) : null]
    .filter(Boolean)
    .join(' · ');
}

const requestRank = (status: string) => ((ACTIVE_REQUEST_STATUSES as readonly string[]).includes(status) ? 0 : 1);

/** Suppliers and orders (Phase 5a). Every change is audited; prices only for orders.prices. */
@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- Suppliers ----------

  async suppliers(): Promise<SupplierView[]> {
    const rows = await this.prisma.supplier.findMany({
      include: { orders: { select: { cancelledAt: true, lines: { select: { id: true, quantity: true } } } } },
    });
    const received = await receivedByLine(this.prisma, rows.flatMap((s) => s.orders.flatMap((o) => o.lines.map((l) => l.id))));
    return rows
      .map((s) => ({
        id: s.id,
        name: s.name,
        contactName: s.contactName,
        phone: s.phone,
        active: s.active,
        openOrders: s.orders.filter((o) => isActiveOrder(orderStatusOf(o, received))).length,
        totalOrders: s.orders.length,
      }))
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'he'));
  }

  private async assertNameFree(tx: Tx, name: string, exceptId?: string) {
    const other = await tx.supplier.findFirst({ where: { name: { equals: name.trim(), mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) } });
    if (other) throw nameTaken();
  }

  async createSupplier(actorId: string, input: SupplierInput): Promise<SupplierView[]> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:suppliers'))`;
      await this.assertNameFree(tx, input.name);
      const created = await tx.supplier.create({ data: input });
      await writeAudit(tx, { actorId, action: 'supplier.created', entityType: 'supplier', entityId: created.id, after: { ...input } });
    });
    return this.suppliers();
  }

  /** Edit the details or (de)activate. Never deleted; a deactivated supplier keeps its orders. */
  async updateSupplier(actorId: string, id: string, input: SupplierPatch): Promise<SupplierView[]> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:suppliers'))`;
      const current = isUuid(id) ? await tx.supplier.findUnique({ where: { id } }) : null;
      if (!current) throw new NotFoundException(SUPPLIER_MESSAGES.notFound);
      if (input.name !== undefined && input.name !== current.name) await this.assertNameFree(tx, input.name, id);
      const before: Record<string, Prisma.InputJsonValue | null> = {};
      const after: Record<string, Prisma.InputJsonValue | null> = {};
      for (const key of ['name', 'contactName', 'phone', 'active'] as const) {
        if (input[key] !== undefined && input[key] !== current[key]) {
          before[key] = current[key];
          after[key] = input[key];
        }
      }
      if (Object.keys(after).length === 0) return;
      await tx.supplier.update({ where: { id }, data: after });
      await writeAudit(tx, { actorId, action: 'supplier.updated', entityType: 'supplier', entityId: id, before, after });
    });
    return this.suppliers();
  }

  // ---------- Orders ----------

  private view(row: OrderRow, role: UserRole, received: ReadonlyMap<string, number>): OrderView {
    const prices = can(role, 'orders.prices');
    const lines = row.lines.map((l) => ({
      id: l.id,
      modelId: l.modelId,
      modelName: l.model.name,
      seatSizeId: l.seatSizeId,
      seatSizeLabel: formatSeatSize(l.seatSize),
      quantity: l.quantity,
      received: received.get(l.id) ?? 0,
      ...(prices ? { unitPrice: priceOf(l.unitPrice) } : {}),
    }));
    return {
      id: row.id,
      orderNumber: row.orderNumber,
      supplier: row.supplier,
      orderedOn: dateOnlyFromDb(row.orderedOn),
      note: row.note,
      status: orderStatusOf(row, received),
      lines,
      totalQuantity: lines.reduce((s, l) => s + l.quantity, 0),
      totalReceived: lines.reduce((s, l) => s + l.received, 0),
      ...(prices ? { totalPrice: orderTotalPrice(lines) } : {}),
      createdBy: row.createdBy.fullName,
      createdAt: row.createdAt.toISOString(),
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
      cancelledBy: row.cancelledBy?.fullName ?? null,
      cancelReason: row.cancelReason,
      requests: row.chairRequests
        .map((r) => ({
          id: r.id,
          patient: { id: r.patient.id, displayName: formatPatientName(r.patient), departmentName: r.patient.department.name },
          modelName: r.model.name,
          seatSizeLabel: formatSeatSize(r.seatSize),
          urgency: r.urgency,
          status: r.status,
        }))
        .sort((a, b) => requestRank(a.status) - requestRank(b.status) || b.urgency - a.urgency),
      receipts: row.receipts.map((r) => ({
        id: r.id,
        receiptNumber: r.receiptNumber,
        receivedOn: dateOnlyFromDb(r.receivedOn),
        totalChairs: r.lines.reduce((s, l) => s + l.quantity, 0),
        storageLocationName: r.storageLocation.name,
      })),
      // The order's own receipts first, then those kept with each receiving (5c).
      documents: [
        ...row.documents.map((d) => ({ id: d.id, mimeType: d.mimeType as ReceiptFileType, createdAt: d.createdAt.toISOString(), receiptNumber: null })),
        ...row.receipts.flatMap((r) =>
          r.documents.map((d) => ({ id: d.id, mimeType: d.mimeType as ReceiptFileType, createdAt: d.createdAt.toISOString(), receiptNumber: r.receiptNumber })),
        ),
      ],
    };
  }

  /** Newest first (order date, then number). `active` = only orders still waiting for chairs. */
  async list(auth: AuthContext, query: OrderQuery): Promise<OrderView[]> {
    const rows = await this.prisma.order.findMany({
      where: query.status === 'active' ? { cancelledAt: null } : {},
      include: orderInclude,
      orderBy: [{ orderedOn: 'desc' }, { orderNumber: 'desc' }],
    });
    const received = await receivedByLine(this.prisma, rows.flatMap((r) => r.lines.map((l) => l.id)));
    const views = rows.map((r) => this.view(r, auth.role, received));
    return query.status === 'active' ? views.filter((v) => isActiveOrder(v.status)) : views;
  }

  async get(auth: AuthContext, id: string): Promise<OrderView> {
    const row = isUuid(id) ? await this.prisma.order.findUnique({ where: { id }, include: orderInclude }) : null;
    if (!row) throw new NotFoundException(ORDER_MESSAGES.notFound);
    return this.view(row, auth.role, await receivedByLine(this.prisma, row.lines.map((l) => l.id)));
  }

  /**
   * The last price of each model + size at this supplier: from the newest order (not cancelled) that
   * had a price for it (2026-12-06; filled into a new order line, can be changed).
   */
  async lastPrices(supplierId: string): Promise<LastPrice[]> {
    if (!isUuid(supplierId)) return [];
    const lines = await this.prisma.orderLine.findMany({
      where: { unitPrice: { not: null }, order: { supplierId, cancelledAt: null } },
      select: { modelId: true, seatSizeId: true, unitPrice: true, order: { select: { orderNumber: true, orderedOn: true } } },
    });
    lines.sort((a, b) => b.order.orderedOn.getTime() - a.order.orderedOn.getTime() || b.order.orderNumber - a.order.orderNumber);
    const latest = new Map<string, LastPrice>();
    for (const l of lines) {
      const k = `${l.modelId}|${l.seatSizeId}`;
      if (!latest.has(k)) latest.set(k, { modelId: l.modelId, seatSizeId: l.seatSizeId, unitPrice: priceOf(l.unitPrice)!, orderNumber: l.order.orderNumber });
    }
    return [...latest.values()];
  }

  /** Model + size of every line must exist; a NEW choice must also be active (an existing line may keep an old one). */
  private async checkLines(tx: Tx, lines: OrderInput['lines'], keep: Map<string, { modelId: string; seatSizeId: string }>) {
    const models = new Map((await tx.wheelchairModel.findMany()).map((m) => [m.id, m]));
    const sizes = new Map((await tx.seatSize.findMany()).map((s) => [s.id, s]));
    lines.forEach((line, i) => {
      const old = line.id ? keep.get(line.id) : undefined;
      const model = models.get(line.modelId);
      if (!model || (!model.active && old?.modelId !== line.modelId)) throw fieldError(`lines.${i}.modelId`, ORDER_MESSAGES.modelMissing);
      const size = sizes.get(line.seatSizeId);
      if (!size || (!size.active && old?.seatSizeId !== line.seatSizeId)) throw fieldError(`lines.${i}.seatSizeId`, ORDER_MESSAGES.sizeMissing);
    });
    return {
      text: (l: { modelId: string; seatSizeId: string; quantity: number; unitPrice: number | null }) =>
        lineText({ model: models.get(l.modelId)!.name, size: formatSeatSize(sizes.get(l.seatSizeId)!), quantity: l.quantity, unitPrice: l.unitPrice }),
    };
  }

  private async supplierFor(tx: Tx, supplierId: string, currentId?: string) {
    const supplier = isUuid(supplierId) ? await tx.supplier.findUnique({ where: { id: supplierId } }) : null;
    if (!supplier) throw fieldError('supplierId', ORDER_MESSAGES.supplierMissing);
    // A deactivated supplier may stay on an order it already had, never be chosen anew.
    if (!supplier.active && supplier.id !== currentId) throw fieldError('supplierId', SUPPLIER_MESSAGES.inactive);
    return supplier;
  }

  private lineData(line: OrderInput['lines'][number], index: number) {
    return {
      modelId: line.modelId,
      seatSizeId: line.seatSizeId,
      quantity: line.quantity,
      unitPrice: line.unitPrice === null ? null : line.unitPrice.toFixed(2),
      sortOrder: index,
    };
  }

  /** The order + how many requests this save linked / released (shown after saving). */
  private async saved(auth: AuthContext, id: string, changes: LinkChanges): Promise<OrderSaveResult> {
    return { ...(await this.get(auth, id)), requestsLinked: changes.linked, requestsReleased: changes.released };
  }

  async create(auth: AuthContext, input: OrderInput): Promise<OrderSaveResult> {
    // The receipt file is checked before anything is written (5c).
    const file = input.receiptFile ? decodeReceiptFile(input.receiptFile) : null;
    const { id, changes } = await this.prisma.$transaction(async (tx) => {
      const supplier = await this.supplierFor(tx, input.supplierId);
      const lines = input.lines.map((l) => ({ ...l, id: undefined }));
      const { text } = await this.checkLines(tx, lines, new Map());
      const created = await tx.order.create({
        data: {
          supplierId: supplier.id,
          orderedOn: dateOnlyToDb(input.orderedOn),
          note: input.note,
          createdById: auth.userId,
          lines: { create: lines.map((l, i) => this.lineData(l, i)) },
        },
      });
      await writeAudit(tx, {
        actorId: auth.userId,
        action: 'order.created',
        entityType: 'order',
        entityId: created.id,
        after: { orderNumber: created.orderNumber, supplier: supplier.name, orderedOn: input.orderedOn, note: input.note, lines: lines.map(text), receiptFile: Boolean(file) },
      });
      if (file) await storeReceiptFile(tx, { orderId: created.id }, file, auth.userId);
      // Open requests of the same model + size are marked "הוזמן" (2026-12-06).
      return { id: created.id, changes: await syncOrderRequests(tx, created.id, auth.userId) };
    });
    return this.saved(auth, id, changes);
  }

  /**
   * Replaces the order's details and lines (matched by id). Refused for a cancelled or fully
   * received order; a line that already received chairs cannot be removed or go below them (5b).
   */
  async update(auth: AuthContext, id: string, input: OrderInput): Promise<OrderSaveResult> {
    const file = input.receiptFile ? decodeReceiptFile(input.receiptFile) : null;
    const changes = await this.prisma.$transaction(async (tx) => {
      if (!isUuid(id)) throw new NotFoundException(ORDER_MESSAGES.notFound);
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
      const current = await tx.order.findUnique({ where: { id }, include: { supplier: true, lines: { orderBy: { sortOrder: 'asc' } } } });
      if (!current) throw new NotFoundException(ORDER_MESSAGES.notFound);
      const received = await receivedByLine(tx, current.lines.map((l) => l.id));
      if (!isActiveOrder(orderStatusOf(current, received))) throw new ConflictException(ORDER_MESSAGES.notEditable);
      const supplier = await this.supplierFor(tx, input.supplierId, current.supplierId);

      const existing = new Map(current.lines.map((l) => [l.id, l]));
      // An unknown line id (another order's, or made up) is treated as a new line.
      const lines = input.lines.map((l) => (l.id && existing.has(l.id) ? l : { ...l, id: undefined }));
      lines.forEach((l, i) => {
        if (l.id && l.quantity < (received.get(l.id) ?? 0)) throw fieldError(`lines.${i}.quantity`, ORDER_MESSAGES.belowReceived);
      });
      const kept = new Set(lines.map((l) => l.id).filter(Boolean));
      const removed = current.lines.filter((l) => !kept.has(l.id));
      if (removed.some((l) => (received.get(l.id) ?? 0) > 0)) throw new ConflictException(ORDER_MESSAGES.receivedLine);
      const { text } = await this.checkLines(tx, lines, existing);

      // Lines removed while nothing was received from them are not data yet – they are deleted (the audit keeps them).
      if (removed.length) await tx.orderLine.deleteMany({ where: { id: { in: removed.map((l) => l.id) } } });
      for (const [i, l] of lines.entries()) {
        if (l.id) await tx.orderLine.update({ where: { id: l.id }, data: this.lineData(l, i) });
        else await tx.orderLine.create({ data: { ...this.lineData(l, i), orderId: id } });
      }
      await tx.order.update({ where: { id }, data: { supplierId: supplier.id, orderedOn: dateOnlyToDb(input.orderedOn), note: input.note } });

      const beforeLines = current.lines.map((l) => text({ ...l, unitPrice: priceOf(l.unitPrice) }));
      const afterLines = lines.map(text);
      const before: Record<string, Prisma.InputJsonValue | null> = {};
      const after: Record<string, Prisma.InputJsonValue | null> = {};
      const diff = (key: string, a: Prisma.InputJsonValue | null, b: Prisma.InputJsonValue | null) => {
        if (JSON.stringify(a) !== JSON.stringify(b)) {
          before[key] = a;
          after[key] = b;
        }
      };
      diff('supplier', current.supplier.name, supplier.name);
      diff('orderedOn', dateOnlyFromDb(current.orderedOn), input.orderedOn);
      diff('note', current.note, input.note);
      diff('lines', beforeLines, afterLines);
      // A receipt file is added (never replaces an earlier one).
      if (file) {
        await storeReceiptFile(tx, { orderId: id }, file, auth.userId);
        after.receiptFile = true;
      }
      if (Object.keys(after).length) {
        await writeAudit(tx, { actorId: auth.userId, action: 'order.updated', entityType: 'order', entityId: id, before: { orderNumber: current.orderNumber, ...before }, after });
      }
      // More room → more open requests are marked "הוזמן"; less room → the least urgent extra ones go back to "פתוחה".
      return syncOrderRequests(tx, id, auth.userId, lineKeys(current.lines));
    });
    return this.saved(auth, id, changes);
  }

  /** "ביטול הזמנה": only while it still waits for chairs. Its "הוזמן" requests go back to "פתוחה" (2026-12-06). */
  async cancel(auth: AuthContext, id: string, input: CancelInput): Promise<OrderView> {
    await this.prisma.$transaction(async (tx) => {
      if (!isUuid(id)) throw new NotFoundException(ORDER_MESSAGES.notFound);
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
      const current = await tx.order.findUnique({ where: { id }, include: { lines: { select: { id: true, quantity: true } } } });
      if (!current) throw new NotFoundException(ORDER_MESSAGES.notFound);
      if (current.cancelledAt) throw new ConflictException(ORDER_MESSAGES.alreadyCancelled);
      if (!isActiveOrder(await loadOrderStatus(tx, current))) throw new ConflictException(ORDER_MESSAGES.cannotCancel);
      await tx.order.update({ where: { id }, data: { cancelledAt: new Date(), cancelledById: auth.userId, cancelReason: input.reason } });
      const released = await releaseOrderRequests(tx, current, auth.userId);
      await writeAudit(tx, {
        actorId: auth.userId,
        action: 'order.cancelled',
        entityType: 'order',
        entityId: id,
        before: { orderNumber: current.orderNumber },
        after: { reason: input.reason, requestsReopened: released },
      });
    });
    return this.get(auth, id);
  }
}
