import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { DUPLICATE_SERIAL_CODE, formatAssetCode, REPEAT_FILE_CODE, type ChairImportResult, type importChairsSchema } from '@galgalook/shared';
import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { writeAudit } from '../audit/write-audit.ts';
import type { AuthContext } from '../auth/decorators.ts';
import { notifyMatchingChair } from '../notifications/notify.ts';
import { isUuid } from '../orders/order-records.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { MOVE_REASONS } from '../wheelchairs/wheelchairs.service.ts';

type ImportInput = z.output<typeof importChairsSchema>;

const rowError = (index: number, line: number, message: string) =>
  new BadRequestException({ statusCode: 400, message: `שורה ${line}: ${message}`, errors: [{ path: `rows.${index}`, message }] });
const confirmNeeded = (code: string, message: string) => new ConflictException({ statusCode: 409, message, code });

/**
 * "ייבוא כיסאות מקובץ" (Phase 5e): chairs from a CSV (read and matched in the browser) are checked
 * again and created in one transaction – each with its own code and barcode, in its storage room, with
 * "קליטה למלאי" in the history. Duplicate checks (each needs a confirmation): the same file imported
 * before (SHA-256 of the rows), a serial number that already exists or appears twice in the file.
 */
@Injectable()
export class ChairImportsService {
  constructor(private readonly prisma: PrismaService) {}

  async import(auth: AuthContext, input: ImportInput): Promise<ChairImportResult> {
    const hash = createHash('sha256').update(JSON.stringify(input.rows)).digest('hex');
    const result = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:chair-imports'))`;
        const [models, sizes, rooms] = await Promise.all([
          tx.wheelchairModel.findMany({ where: { active: true }, select: { id: true } }),
          tx.seatSize.findMany({ where: { active: true }, select: { id: true } }),
          tx.location.findMany({ where: { active: true, type: 'storage' }, select: { id: true } }),
        ]);
        const ok = { models: new Set(models.map((m) => m.id)), sizes: new Set(sizes.map((s) => s.id)), rooms: new Set(rooms.map((r) => r.id)) };
        input.rows.forEach((row, i) => {
          if (!isUuid(row.modelId) || !ok.models.has(row.modelId)) throw rowError(i, row.line, 'דגם לא מוכר');
          if (!isUuid(row.seatSizeId) || !ok.sizes.has(row.seatSizeId)) throw rowError(i, row.line, 'מידה לא מוכרת');
          if (!isUuid(row.storageLocationId) || !ok.rooms.has(row.storageLocationId)) throw rowError(i, row.line, 'מחסן לא מוכר');
          if (row.acquisitionDate && Number.isNaN(Date.parse(`${row.acquisitionDate}T00:00:00Z`))) throw rowError(i, row.line, 'תאריך לא תקין');
        });

        if (!input.allowRepeatFile) {
          const before = await tx.chairImport.findFirst({ where: { contentHash: hash }, orderBy: { createdAt: 'desc' } });
          if (before) {
            const when = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', year: 'numeric' }).format(before.createdAt);
            throw confirmNeeded(REPEAT_FILE_CODE, `הקובץ הזה כבר יובא ב-${when} (ייבוא ${before.importNumber}). ייבוא נוסף ייצור את הכיסאות פעם שנייה.`);
          }
        }
        if (!input.allowDuplicateSerials) {
          const serials = input.rows.filter((r) => r.serialNumber).map((r) => r.serialNumber!);
          const parts: string[] = [];
          const seen = new Map<string, number>();
          for (const row of input.rows) {
            if (!row.serialNumber) continue;
            const key = row.serialNumber.toLowerCase();
            if (seen.has(key)) parts.push(`המספר הסידורי ${row.serialNumber} מופיע פעמיים (שורות ${seen.get(key)} ו-${row.line})`);
            else seen.set(key, row.line);
          }
          if (serials.length) {
            const existing = await tx.wheelchair.findMany({
              where: { OR: serials.map((s) => ({ serialNumber: { equals: s, mode: 'insensitive' as const } })) },
              select: { serialNumber: true, assetNumber: true },
              orderBy: { assetNumber: 'asc' },
            });
            parts.unshift(...existing.map((c) => `המספר הסידורי ${c.serialNumber} כבר קיים בכיסא ${formatAssetCode(c.assetNumber)}`));
          }
          if (parts.length) throw confirmNeeded(DUPLICATE_SERIAL_CODE, `${parts.slice(0, 10).join('; ')}${parts.length > 10 ? ` ועוד ${parts.length - 10}` : ''}.`);
        }

        const record = await tx.chairImport.create({
          data: { fileName: input.fileName, contentHash: hash, rowCount: input.rows.length, createdById: auth.userId },
        });
        await tx.wheelchair.createMany({
          data: input.rows.map((r) => ({
            modelId: r.modelId,
            seatSizeId: r.seatSizeId,
            storageLocationId: r.storageLocationId,
            manufacturer: r.manufacturer,
            serialNumber: r.serialNumber,
            acquisitionDate: r.acquisitionDate ? new Date(`${r.acquisitionDate}T00:00:00Z`) : null,
            notes: r.notes,
            chairImportId: record.id,
          })),
        });
        // createMany keeps the order of the rows: the n-th new code belongs to the n-th row.
        const chairs = await tx.wheelchair.findMany({
          where: { chairImportId: record.id },
          select: { id: true, assetNumber: true, storageLocationId: true, modelId: true, seatSizeId: true },
          orderBy: { assetNumber: 'asc' },
        });
        const at = new Date();
        await tx.locationEvent.createMany({
          data: chairs.map((c) => ({ wheelchairId: c.id, toLocationId: c.storageLocationId!, at, reason: MOVE_REASONS.received, actorId: auth.userId })),
        });
        // Patients waiting for a model + size: one "כיסא מתאים התפנה" per model + size of the file.
        const firstOfKind = new Map<string, string>();
        for (const c of chairs) if (!firstOfKind.has(`${c.modelId}|${c.seatSizeId}`)) firstOfKind.set(`${c.modelId}|${c.seatSizeId}`, c.id);
        for (const id of firstOfKind.values()) await notifyMatchingChair(tx, id);
        await writeAudit(tx, {
          actorId: auth.userId,
          action: 'wheelchairs.imported',
          entityType: 'chair_import',
          entityId: record.id,
          after: { importNumber: record.importNumber, fileName: input.fileName, count: chairs.length, assetCodes: chairs.map((c) => formatAssetCode(c.assetNumber)) },
        });
        return {
          importNumber: record.importNumber,
          chairs: chairs.map((c, i) => ({ id: c.id, assetNumber: c.assetNumber, assetCode: formatAssetCode(c.assetNumber), line: input.rows[i]!.line })),
        };
      },
      { timeout: 60_000, maxWait: 15_000 },
    );
    return result;
  }
}
