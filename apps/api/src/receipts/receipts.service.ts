import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  DUPLICATE_SERIAL_CODE,
  formatAssetCode,
  formatSeatSize,
  MAX_CHAIRS_PER_RECEIPT,
  OVER_RECEIVE_CODE,
  RECEIPT_MESSAGES,
  RECEIPT_SOURCE_LABELS,
  type ReceiptView,
  type receiveFromOrderSchema,
  type receiveWithoutOrderSchema,
} from '@galgalook/shared';
import type { z } from 'zod';
import { writeAudit } from '../audit/write-audit.ts';
import type { AuthContext } from '../auth/decorators.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { notifyMatchingChair, notifyOrderedChairArrived } from '../notifications/notify.ts';
import { dateOnlyFromDb, dateOnlyToDb, isUuid, receivedByLine } from '../orders/order-records.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { MOVE_REASONS } from '../wheelchairs/wheelchairs.service.ts';
import { decodeReceiptFile, storeReceiptFile } from '../receipt-scan/document-files.ts';

type Tx = Prisma.TransactionClient;
type FromOrder = z.output<typeof receiveFromOrderSchema>;
type WithoutOrder = z.output<typeof receiveWithoutOrderSchema>;
type ReceiveInput = FromOrder | WithoutOrder;

/**
 * A receiving writes a handful of queries whatever the number of chairs (createMany for the chairs
 * and their movement events), so 200 chairs take about as long as 2. It still gets a longer
 * transaction limit than Prisma's 5 s default, so a slow or busy computer never fails it
 * (user request 2026-12-03).
 */
export const RECEIPT_TRANSACTION = { timeout: 60_000, maxWait: 15_000 } as const;

const fieldError = (path: string, message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ path, message }] });
const confirmNeeded = (code: string, message: string) => new ConflictException({ statusCode: 409, message, code });

const receiptInclude = {
  order: { select: { id: true, orderNumber: true, supplier: { select: { name: true } } } },
  storageLocation: { select: { name: true } },
  createdBy: { select: { fullName: true } },
  lines: {
    orderBy: { sortOrder: 'asc' },
    include: {
      model: { select: { name: true } },
      seatSize: true,
      wheelchairs: { select: { id: true, assetNumber: true, serialNumber: true }, orderBy: { assetNumber: 'asc' } },
    },
  },
  documents: { select: { id: true }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.ReceiptInclude;
type ReceiptRow = Prisma.ReceiptGetPayload<{ include: typeof receiptInclude }>;

/** One line to create: model, size, how many, their serial numbers, the order line. */
interface PlannedLine {
  orderLineId: string | null;
  modelId: string;
  seatSizeId: string;
  modelName: string;
  sizeLabel: string;
  quantity: number;
  serials: Array<string | null>;
}

/** Receiving chairs (Phase 5b): physio manager and management (orders.manage). */
@Injectable()
export class ReceiptsService {
  constructor(private readonly prisma: PrismaService) {}

  private view(row: ReceiptRow, requestsNotified = 0): ReceiptView {
    const lines = row.lines.map((l) => ({
      id: l.id,
      orderLineId: l.orderLineId,
      modelName: l.model.name,
      seatSizeLabel: formatSeatSize(l.seatSize),
      quantity: l.quantity,
      chairs: l.wheelchairs.map((c) => ({ id: c.id, assetNumber: c.assetNumber, assetCode: formatAssetCode(c.assetNumber), serialNumber: c.serialNumber })),
    }));
    const chairs = lines.flatMap((l) => l.chairs).sort((a, b) => a.assetNumber - b.assetNumber);
    return {
      id: row.id,
      receiptNumber: row.receiptNumber,
      source: row.source,
      order: row.order ? { id: row.order.id, orderNumber: row.order.orderNumber, supplierName: row.order.supplier.name } : null,
      storageLocationName: row.storageLocation.name,
      receivedOn: dateOnlyFromDb(row.receivedOn),
      note: row.note,
      createdBy: row.createdBy.fullName,
      createdAt: row.createdAt.toISOString(),
      lines,
      totalChairs: chairs.length,
      chairIds: chairs.map((c) => c.id),
      requestsNotified,
      documentIds: row.documents.map((d) => d.id),
    };
  }

  /** Newest first (the "קליטה" tab). */
  async list(): Promise<ReceiptView[]> {
    const rows = await this.prisma.receipt.findMany({ include: receiptInclude, orderBy: { receiptNumber: 'desc' }, take: 100 });
    return rows.map((r) => this.view(r));
  }

  async get(id: string, requestsNotified = 0): Promise<ReceiptView> {
    const row = isUuid(id) ? await this.prisma.receipt.findUnique({ where: { id }, include: receiptInclude }) : null;
    if (!row) throw new NotFoundException(RECEIPT_MESSAGES.notFound);
    return this.view(row, requestsNotified);
  }

  /** The lines of a receiving from an order (checked against the locked order). */
  private async planFromOrder(tx: Tx, input: FromOrder): Promise<PlannedLine[]> {
    if (!isUuid(input.orderId)) throw new NotFoundException('ההזמנה לא נמצאה.');
    // One receiving of an order at a time: the "more than ordered" check sees every earlier one.
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ${input.orderId}::uuid FOR UPDATE`;
    const order = await tx.order.findUnique({
      where: { id: input.orderId },
      include: { lines: { include: { model: true, seatSize: true } } },
    });
    if (!order) throw new NotFoundException('ההזמנה לא נמצאה.');
    if (order.cancelledAt) throw new ConflictException(RECEIPT_MESSAGES.orderCancelled);
    const byId = new Map(order.lines.map((l) => [l.id, l]));
    const received = await receivedByLine(tx, order.lines.map((l) => l.id));
    const over: string[] = [];
    const planned: PlannedLine[] = [];
    input.lines.forEach((l, i) => {
      const line = byId.get(l.orderLineId);
      if (!line) throw fieldError(`lines.${i}.orderLineId`, RECEIPT_MESSAGES.lineNotInOrder);
      if (l.quantity === 0) return;
      const already = received.get(line.id) ?? 0;
      const sizeLabel = formatSeatSize(line.seatSize);
      if (already + l.quantity > line.quantity) {
        over.push(`${line.model.name} · ${sizeLabel}: הוזמנו ${line.quantity}, כבר התקבלו ${already}, עכשיו ${l.quantity}`);
      }
      planned.push({
        orderLineId: line.id,
        modelId: line.modelId,
        seatSizeId: line.seatSizeId,
        modelName: line.model.name,
        sizeLabel,
        quantity: l.quantity,
        serials: l.serialNumbers,
      });
    });
    if (over.length && !input.allowOverReceive) {
      throw confirmNeeded(OVER_RECEIVE_CODE, `מתקבלים יותר כיסאות ממה שהוזמן – ${over.join('; ')}.`);
    }
    return planned;
  }

  private async planWithoutOrder(tx: Tx, input: WithoutOrder): Promise<PlannedLine[]> {
    const model = isUuid(input.modelId) ? await tx.wheelchairModel.findUnique({ where: { id: input.modelId } }) : null;
    if (!model || !model.active) throw fieldError('modelId', RECEIPT_MESSAGES.modelMissing);
    const size = isUuid(input.seatSizeId) ? await tx.seatSize.findUnique({ where: { id: input.seatSizeId } }) : null;
    if (!size || !size.active) throw fieldError('seatSizeId', RECEIPT_MESSAGES.sizeMissing);
    return [
      {
        orderLineId: null,
        modelId: model.id,
        seatSizeId: size.id,
        modelName: model.name,
        sizeLabel: formatSeatSize(size),
        quantity: input.quantity,
        serials: input.serialNumbers,
      },
    ];
  }

  /** Serial numbers typed twice in this receiving, or already on another chair → a confirmation. */
  private async checkSerials(tx: Tx, lines: PlannedLine[], allow: boolean) {
    const serials = lines.flatMap((l) => l.serials).filter((s): s is string => Boolean(s));
    if (serials.length === 0 || allow) return;
    const seen = new Set<string>();
    const twice = new Set<string>();
    for (const s of serials) {
      const key = s.toLowerCase();
      if (seen.has(key)) twice.add(s);
      seen.add(key);
    }
    const existing = await tx.wheelchair.findMany({
      where: { OR: serials.map((s) => ({ serialNumber: { equals: s, mode: 'insensitive' as const } })) },
      select: { serialNumber: true, assetNumber: true },
      orderBy: { assetNumber: 'asc' },
    });
    const parts = [
      ...existing.map((c) => `המספר הסידורי ${c.serialNumber} כבר קיים בכיסא ${formatAssetCode(c.assetNumber)}`),
      ...[...twice].map((s) => `המספר הסידורי ${s} הוזן פעמיים`),
    ];
    if (parts.length) throw confirmNeeded(DUPLICATE_SERIAL_CODE, `${parts.join('; ')}.`);
  }

  /**
   * One receiving, all or nothing: the receipt, its lines, every chair (own code + barcode token,
   * acquisition date = receiving date, no manufacturer – 2026-12-06), "קליטה למלאי" in the
   * movement history, "הכיסא שהוזמן הגיע" to requesters of the order and "כיסא מתאים התפנה" to the
   * others, one audit entry. The same idempotency key returns the first receiving, creating nothing.
   */
  async receive(auth: AuthContext, input: ReceiveInput): Promise<ReceiptView> {
    // The receipt file (5c) is checked before anything is written.
    const file = input.receiptFile ? decodeReceiptFile(input.receiptFile) : null;
    const { id, notified } = await this.prisma.$transaction(async (tx) => {
      // Same key at the same moment (a double click): the second waits here, then finds the first.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`galgalook:receipt:${input.idempotencyKey}`}))`;
      const existing = await tx.receipt.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) return { id: existing.id, notified: 0 };

      const storage = isUuid(input.storageLocationId) ? await tx.location.findUnique({ where: { id: input.storageLocationId } }) : null;
      if (!storage || storage.type !== 'storage' || !storage.active) throw fieldError('storageLocationId', RECEIPT_MESSAGES.storageMissing);

      const lines = input.source === 'order' ? await this.planFromOrder(tx, input) : await this.planWithoutOrder(tx, input);
      const total = lines.reduce((s, l) => s + l.quantity, 0);
      if (total === 0) throw fieldError('lines', RECEIPT_MESSAGES.nothing);
      if (total > MAX_CHAIRS_PER_RECEIPT) throw fieldError('lines', RECEIPT_MESSAGES.tooMany);
      await this.checkSerials(tx, lines, input.allowDuplicateSerials);

      const receivedOn = dateOnlyToDb(input.receivedOn);
      const receipt = await tx.receipt.create({
        data: {
          source: input.source,
          orderId: input.source === 'order' ? input.orderId : null,
          storageLocationId: storage.id,
          receivedOn,
          note: input.note,
          idempotencyKey: input.idempotencyKey,
          createdById: auth.userId,
        },
      });
      if (file) await storeReceiptFile(tx, { receiptId: receipt.id }, file, auth.userId);
      const at = new Date();
      const told = new Set<string>();
      const codes: number[] = [];
      for (const [index, line] of lines.entries()) {
        const receiptLine = await tx.receiptLine.create({
          data: {
            receiptId: receipt.id,
            orderLineId: line.orderLineId,
            modelId: line.modelId,
            seatSizeId: line.seatSizeId,
            quantity: line.quantity,
            sortOrder: index,
          },
        });
        await tx.wheelchair.createMany({
          data: Array.from({ length: line.quantity }, (_, i) => ({
            modelId: line.modelId,
            seatSizeId: line.seatSizeId,
            storageLocationId: storage.id,
            serialNumber: line.serials[i] ?? null,
            acquisitionDate: receivedOn,
            receiptLineId: receiptLine.id,
          })),
        });
        const chairs = await tx.wheelchair.findMany({ where: { receiptLineId: receiptLine.id }, select: { id: true, assetNumber: true }, orderBy: { assetNumber: 'asc' } });
        codes.push(...chairs.map((c) => c.assetNumber));
        await tx.locationEvent.createMany({
          data: chairs.map((c) => ({ wheelchairId: c.id, toLocationId: storage.id, at, reason: MOVE_REASONS.received, actorId: auth.userId })),
        });
        const chairIds = chairs.map((c) => c.id);
        const arrived =
          input.source === 'order'
            ? await notifyOrderedChairArrived(tx, { orderId: input.orderId, modelId: line.modelId, seatSizeId: line.seatSizeId, chairIds })
            : new Set<string>();
        for (const r of arrived) told.add(r);
        // Patients waiting for this model + size: ONE "כיסא מתאים התפנה" per receiving line (not one per chair).
        await notifyMatchingChair(tx, chairIds[0]!, { exceptRequestIds: arrived });
      }
      await writeAudit(tx, {
        actorId: auth.userId,
        action: 'receipt.created',
        entityType: 'receipt',
        entityId: receipt.id,
        after: {
          receiptNumber: receipt.receiptNumber,
          source: RECEIPT_SOURCE_LABELS[input.source],
          orderId: input.source === 'order' ? input.orderId : null,
          storage: storage.name,
          receivedOn: input.receivedOn,
          note: input.note,
          lines: lines.map((l) => `${l.modelName} · ${l.sizeLabel} × ${l.quantity}`),
          assetCodes: codes.map(formatAssetCode),
          receiptFile: Boolean(file),
        },
      });
      return { id: receipt.id, notified: told.size };
    }, RECEIPT_TRANSACTION);
    return this.get(id, notified);
  }
}
