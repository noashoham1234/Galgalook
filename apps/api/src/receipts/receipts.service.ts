import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ADDITION_MESSAGES,
  DUPLICATE_SERIAL_CODE,
  formatAssetCode,
  formatSeatSize,
  type addChairsSchema,
  type ChairAdditionView,
} from '@galgalook/shared';
import type { z } from 'zod';
import { writeAudit } from '../audit/write-audit.ts';
import type { AuthContext } from '../auth/decorators.ts';
import { dateOnlyFromDb, dateOnlyToDb, isUuid } from '../common/uuid.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { receiveRequestsForNewChairs } from '../notifications/notify.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { decodeReceiptFile, storeReceiptFile } from '../receipt-scan/document-files.ts';
import { MOVE_REASONS } from '../wheelchairs/wheelchairs.service.ts';

type Tx = Prisma.TransactionClient;
type AddInput = z.output<typeof addChairsSchema>;

/**
 * An addition is a handful of queries whatever its size (createMany), with a long transaction limit so
 * a slow or busy computer never fails it (user request 2026-12-03).
 */
export const ADDITION_TRANSACTION = { timeout: 60_000, maxWait: 15_000 } as const;

const fieldError = (path: string, message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ path, message }] });
const confirmNeeded = (code: string, message: string) => new ConflictException({ statusCode: 409, message, code });

const additionInclude = {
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
type AdditionRow = Prisma.ReceiptGetPayload<{ include: typeof additionInclude }>;

/**
 * "הוספת כיסאות" (2026-12-07; the 5b receiving without orders): chairs.edit – the same people who
 * add a chair. Stored in the `receipts` / `receipt_lines` tables.
 */
@Injectable()
export class ReceiptsService {
  constructor(private readonly prisma: PrismaService) {}

  private view(row: AdditionRow): Omit<ChairAdditionView, 'requestsReceived'> {
    const lines = row.lines.map((l) => ({
      id: l.id,
      modelName: l.model.name,
      seatSizeLabel: formatSeatSize(l.seatSize),
      quantity: l.quantity,
      chairs: l.wheelchairs.map((c) => ({ id: c.id, assetNumber: c.assetNumber, assetCode: formatAssetCode(c.assetNumber), serialNumber: c.serialNumber })),
    }));
    const chairs = lines.flatMap((l) => l.chairs).sort((a, b) => a.assetNumber - b.assetNumber);
    return {
      id: row.id,
      additionNumber: row.receiptNumber,
      storageLocationName: row.storageLocation.name,
      receivedOn: dateOnlyFromDb(row.receivedOn),
      note: row.note,
      createdBy: row.createdBy.fullName,
      createdAt: row.createdAt.toISOString(),
      lines,
      totalChairs: chairs.length,
      chairIds: chairs.map((c) => c.id),
      documentIds: row.documents.map((d) => d.id),
    };
  }

  /** How many requests this addition marked "התקבל" (from the audit log – also right for a repeated save). */
  private async requestsReceived(additionId: string): Promise<number> {
    const audit = await this.prisma.auditLog.findFirst({ where: { action: 'wheelchairs.added', entityId: additionId }, select: { after: true } });
    const value = (audit?.after as { requestsReceived?: number } | null)?.requestsReceived;
    return typeof value === 'number' ? value : 0;
  }

  async get(id: string): Promise<ChairAdditionView> {
    const row = isUuid(id) ? await this.prisma.receipt.findUnique({ where: { id }, include: additionInclude }) : null;
    if (!row) throw new NotFoundException(ADDITION_MESSAGES.notFound);
    return { ...this.view(row), requestsReceived: await this.requestsReceived(row.id) };
  }

  /** Serial numbers typed twice here, or already on another chair → a confirmation. */
  private async checkSerials(tx: Tx, input: AddInput) {
    const serials = input.lines.flatMap((l) => l.serialNumbers).filter((s): s is string => Boolean(s));
    if (serials.length === 0 || input.allowDuplicateSerials) return;
    const seen = new Set<string>();
    const twice = new Set<string>();
    for (const s of serials) {
      if (seen.has(s.toLowerCase())) twice.add(s);
      seen.add(s.toLowerCase());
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
   * One addition, all or nothing: its lines, every chair (own code + barcode token, the storage room,
   * acquisition date = the date chosen, serial numbers in order), "קליטה למלאי" in the history, one
   * "כיסא מתאים התפנה" per line, the scanned order document (if any), one audit entry. The same
   * idempotency key returns the first addition, creating nothing.
   */
  async add(auth: AuthContext, input: AddInput): Promise<ChairAdditionView> {
    const file = input.receiptFile ? decodeReceiptFile(input.receiptFile) : null;
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`galgalook:receipt:${input.idempotencyKey}`}))`;
      const existing = await tx.receipt.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) return existing.id;

      const storage = isUuid(input.storageLocationId) ? await tx.location.findUnique({ where: { id: input.storageLocationId } }) : null;
      if (!storage || storage.type !== 'storage' || !storage.active) throw fieldError('storageLocationId', ADDITION_MESSAGES.storageMissing);
      const [models, sizes] = await Promise.all([tx.wheelchairModel.findMany({ where: { active: true } }), tx.seatSize.findMany({ where: { active: true } })]);
      const lines = input.lines.map((l, i) => {
        const model = models.find((m) => m.id === l.modelId);
        if (!model) throw fieldError(`lines.${i}.modelId`, ADDITION_MESSAGES.modelMissing);
        const size = sizes.find((s) => s.id === l.seatSizeId);
        if (!size) throw fieldError(`lines.${i}.seatSizeId`, ADDITION_MESSAGES.sizeMissing);
        return { ...l, modelName: model.name, sizeLabel: formatSeatSize(size) };
      });
      await this.checkSerials(tx, input);

      const receivedOn = dateOnlyToDb(input.receivedOn);
      const addition = await tx.receipt.create({
        data: { storageLocationId: storage.id, receivedOn, note: input.note, idempotencyKey: input.idempotencyKey, createdById: auth.userId },
      });
      if (file) await storeReceiptFile(tx, { receiptId: addition.id }, file, auth.userId);
      const at = new Date();
      const codes: number[] = [];
      const added: Array<{ id: string; modelId: string; seatSizeId: string }> = [];
      for (const [index, line] of lines.entries()) {
        const additionLine = await tx.receiptLine.create({
          data: { receiptId: addition.id, modelId: line.modelId, seatSizeId: line.seatSizeId, quantity: line.quantity, sortOrder: index },
        });
        await tx.wheelchair.createMany({
          data: Array.from({ length: line.quantity }, (_, i) => ({
            modelId: line.modelId,
            seatSizeId: line.seatSizeId,
            storageLocationId: storage.id,
            serialNumber: line.serialNumbers[i] ?? null,
            manufacturer: line.manufacturer,
            // "הערות" of the form is the note of every chair added (2026-12-08).
            notes: input.note,
            acquisitionDate: receivedOn,
            receiptLineId: additionLine.id,
          })),
        });
        const chairs = await tx.wheelchair.findMany({ where: { receiptLineId: additionLine.id }, select: { id: true, assetNumber: true }, orderBy: { assetNumber: 'asc' } });
        codes.push(...chairs.map((c) => c.assetNumber));
        await tx.locationEvent.createMany({
          data: chairs.map((c) => ({ wheelchairId: c.id, toLocationId: storage.id, at, reason: MOVE_REASONS.received, actorId: auth.userId })),
        });
        added.push(...chairs.map((c) => ({ id: c.id, modelId: line.modelId, seatSizeId: line.seatSizeId })));
      }
      // "הוזמן" requests of the same model + size become "התקבל" (one per chair, most urgent first); the
      // rest of the chairs tell the others "כיסא מתאים התפנה" (2026-12-08).
      const requestsReceived = await receiveRequestsForNewChairs(tx, added, auth.userId, at);
      await writeAudit(tx, {
        actorId: auth.userId,
        action: 'wheelchairs.added',
        entityType: 'receipt',
        entityId: addition.id,
        after: {
          additionNumber: addition.receiptNumber,
          storage: storage.name,
          receivedOn: input.receivedOn,
          note: input.note,
          lines: lines.map((l) => `${l.modelName} · ${l.sizeLabel} × ${l.quantity}${l.manufacturer ? ` · יצרן: ${l.manufacturer}` : ''}`),
          assetCodes: codes.map(formatAssetCode),
          orderDocument: Boolean(file),
          requestsReceived,
        },
      });
      return addition.id;
    }, ADDITION_TRANSACTION);
    return this.get(id);
  }
}
