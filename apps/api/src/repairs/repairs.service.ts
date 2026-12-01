import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  formatAssetCode,
  formatPatientName,
  formatSeatSize,
  REPAIR_MESSAGES,
  type OpenRepairItem,
  type RepairPhotoData,
} from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { CHAIR_MESSAGES } from '../wheelchairs/wheelchairs.service.ts';
import { chairInclude, chairLocation, SYSTEM_ACTOR } from '../wheelchairs/wheelchair-views.ts';
import { notifyMatchingChair } from '../notifications/notify.ts';
import { closeRepairRecord, decodeRepairPhotos, findOpenRepair, openRepairRecord } from './repair-records.ts';

type Tx = Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string | undefined): v is string => !!v && UUID.test(v);

/**
 * "העברה לתיקון" / "סיום תיקון – הכיסא תקין" (Phase 4b). Each runs in one
 * transaction with the chair row locked; an assignment is never touched.
 */
@Injectable()
export class RepairsService {
  constructor(private readonly prisma: PrismaService) {}

  private static async lockedChair(tx: Tx, id: string) {
    if (!isUuid(id)) throw new NotFoundException(CHAIR_MESSAGES.notFound);
    await tx.$queryRaw`SELECT id FROM wheelchairs WHERE id = ${id}::uuid FOR UPDATE`;
    const chair = await tx.wheelchair.findUnique({ where: { id }, select: { id: true, assetNumber: true, lifecycle: true, condition: true } });
    if (!chair) throw new NotFoundException(CHAIR_MESSAGES.notFound);
    return chair;
  }

  async open(actorId: string, wheelchairId: string, input: { note: string | null; photos: string[] }): Promise<{ repairId: string }> {
    // Every photo is checked before anything is written.
    const photos = decodeRepairPhotos(input.photos);
    return this.prisma.$transaction(async (tx) => {
      const chair = await RepairsService.lockedChair(tx, wheelchairId);
      if (chair.lifecycle === 'retired') throw new ConflictException(REPAIR_MESSAGES.retired);
      if (chair.condition === 'in_repair' || (await findOpenRepair(tx, chair.id))) throw new ConflictException(REPAIR_MESSAGES.alreadyInRepair);
      const repair = await openRepairRecord(tx, { wheelchairId: chair.id, actorId, note: input.note, photos, at: new Date() });
      await writeAudit(tx, {
        actorId,
        action: 'repair.opened',
        entityType: 'wheelchair',
        entityId: chair.id,
        after: { chair: formatAssetCode(chair.assetNumber), note: input.note, photos: photos.length },
      });
      return { repairId: repair.id };
    });
  }

  async close(actorId: string, wheelchairId: string, input: { note: string | null; photos: string[] }): Promise<{ repairId: string }> {
    const photos = decodeRepairPhotos(input.photos);
    return this.prisma.$transaction(async (tx) => {
      const chair = await RepairsService.lockedChair(tx, wheelchairId);
      const open = await findOpenRepair(tx, chair.id);
      if (!open || chair.condition !== 'in_repair') throw new ConflictException(REPAIR_MESSAGES.notInRepair);
      await closeRepairRecord(tx, { repairId: open.id, wheelchairId: chair.id, actorId, note: input.note, photos, at: new Date() });
      // Fixed and not assigned: tell whoever waits for exactly this model + size.
      await notifyMatchingChair(tx, chair.id);
      await writeAudit(tx, {
        actorId,
        action: 'repair.closed',
        entityType: 'wheelchair',
        entityId: chair.id,
        after: { chair: formatAssetCode(chair.assetNumber), note: input.note, photos: photos.length },
      });
      return { repairId: open.id };
    });
  }

  /** "תחזוקה": every open repair, the oldest first. */
  async listOpen(): Promise<OpenRepairItem[]> {
    const rows = await this.prisma.repair.findMany({
      where: { closedAt: null },
      include: {
        openedBy: { select: { fullName: true } },
        _count: { select: { photos: true } },
        wheelchair: { include: chairInclude },
      },
      orderBy: { openedAt: 'asc' },
    });
    return rows.map((r) => {
      const chair = r.wheelchair;
      const patient = chair.assignments[0]?.patient;
      return {
        repairId: r.id,
        wheelchairId: chair.id,
        assetCode: formatAssetCode(chair.assetNumber),
        modelName: chair.model.name,
        seatSizeLabel: formatSeatSize(chair.seatSize),
        locationName: chairLocation(chair)?.name ?? null,
        patientDisplayName: patient ? formatPatientName(patient) : null,
        openedAt: r.openedAt.toISOString(),
        openedBy: r.openedBy?.fullName ?? SYSTEM_ACTOR,
        faultNote: r.faultNote,
        photoCount: r._count.photos,
      };
    });
  }

  /** One photo as a data URL (only for logged-in users, like every chair view). */
  async photo(id: string): Promise<RepairPhotoData> {
    const row = isUuid(id) ? await this.prisma.repairPhoto.findUnique({ where: { id }, select: { id: true, mimeType: true, data: true } }) : null;
    if (!row) throw new NotFoundException(REPAIR_MESSAGES.photoNotFound);
    return { id: row.id, dataUrl: `data:${row.mimeType};base64,${Buffer.from(row.data).toString('base64')}` };
  }
}
