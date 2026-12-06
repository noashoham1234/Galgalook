import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  formatAssetCode,
  formatPatientName,
  formatSeatSize,
  REPAIR_MESSAGES,
  REPAIR_UNDO_SECONDS,
  type CloseRepairResult,
  type OpenRepairItem,
} from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { CHAIR_MESSAGES } from '../wheelchairs/wheelchairs.service.ts';
import { chairInclude, chairLocation, SYSTEM_ACTOR } from '../wheelchairs/wheelchair-views.ts';
import { notifyMatchingChair } from '../notifications/notify.ts';
import { closeRepairRecord, findOpenRepair, openRepairRecord } from './repair-records.ts';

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
    const chair = await tx.wheelchair.findUnique({
      where: { id },
      select: { id: true, assetNumber: true, lifecycle: true, condition: true, ownership: true, ownerPatientId: true },
    });
    if (!chair) throw new NotFoundException(CHAIR_MESSAGES.notFound);
    return chair;
  }

  async open(actorId: string, wheelchairId: string, input: { note: string | null }): Promise<{ repairId: string }> {
    return this.prisma.$transaction(async (tx) => {
      const chair = await RepairsService.lockedChair(tx, wheelchairId);
      if (chair.lifecycle === 'retired') throw new ConflictException(REPAIR_MESSAGES.retired);
      if (chair.condition === 'in_repair' || (await findOpenRepair(tx, chair.id))) throw new ConflictException(REPAIR_MESSAGES.alreadyInRepair);
      const repair = await openRepairRecord(tx, { wheelchairId: chair.id, actorId, note: input.note, at: new Date() });
      await writeAudit(tx, {
        actorId,
        action: 'repair.opened',
        entityType: 'wheelchair',
        entityId: chair.id,
        after: { chair: formatAssetCode(chair.assetNumber), note: input.note },
      });
      return { repairId: repair.id };
    });
  }

  async close(actorId: string, wheelchairId: string): Promise<CloseRepairResult> {
    return this.prisma.$transaction(async (tx) => {
      const chair = await RepairsService.lockedChair(tx, wheelchairId);
      const open = await findOpenRepair(tx, chair.id);
      if (!open || chair.condition !== 'in_repair') throw new ConflictException(REPAIR_MESSAGES.notInRepair);
      await closeRepairRecord(tx, { repairId: open.id, wheelchairId: chair.id, actorId, at: new Date() });
      // Fixed and not assigned: tell whoever waits for exactly this model + size.
      await notifyMatchingChair(tx, chair.id);
      await writeAudit(tx, {
        actorId,
        action: 'repair.closed',
        entityType: 'wheelchair',
        entityId: chair.id,
        after: { chair: formatAssetCode(chair.assetNumber) },
      });
      // A private chair is back with its owner: a temporary chair they got meanwhile should go
      // back to storage. The screen offers it now; the physio managers get a bell reminder until
      // it is returned (the return resolves it).
      let temporaryChair: CloseRepairResult['temporaryChair'] = null;
      if (chair.ownership === 'private' && chair.ownerPatientId) {
        const temp = await tx.assignment.findFirst({
          where: { patientId: chair.ownerPatientId, endedAt: null, temporary: true },
          include: { wheelchair: { select: { id: true, assetNumber: true } }, patient: true },
        });
        if (temp) {
          temporaryChair = { id: temp.wheelchair.id, assetCode: formatAssetCode(temp.wheelchair.assetNumber), patientDisplayName: formatPatientName(temp.patient) };
          const managers = await tx.user.findMany({ where: { active: true, role: 'physio_manager' }, select: { id: true } });
          const already = await tx.notification.count({ where: { kind: 'temporary_chair_return', wheelchairId: temp.wheelchair.id, resolvedAt: null } });
          if (managers.length && already === 0) {
            await tx.notification.createMany({
              data: managers.map((m) => ({ userId: m.id, kind: 'temporary_chair_return', wheelchairId: temp.wheelchair.id, subjectUserId: actorId })),
            });
          }
        }
      }
      return { repairId: open.id, temporaryChair };
    });
  }

  /**
   * "ביטול" right after "שליחה לתיקון" (2026-12-06): only the same person, only while that repair is still
   * the chair's open one and was opened at most REPAIR_UNDO_SECONDS ago. The repair is closed and marked
   * cancelled (hidden from the history, never deleted) and the chair is "תקין" again. No bell notice –
   * for everyone else the chair never stopped being what it was.
   */
  async undo(actorId: string, wheelchairId: string, repairId: string): Promise<{ repairId: string }> {
    return this.prisma.$transaction(async (tx) => {
      const chair = await RepairsService.lockedChair(tx, wheelchairId);
      const open = await findOpenRepair(tx, chair.id);
      const fresh = open && Date.now() - open.openedAt.getTime() <= REPAIR_UNDO_SECONDS * 1000;
      if (!open || open.id !== repairId || open.openedById !== actorId || !fresh) throw new ConflictException(REPAIR_MESSAGES.undoTooLate);
      const at = new Date();
      await tx.repair.update({ where: { id: open.id }, data: { closedAt: at, closedById: actorId, cancelledAt: at } });
      await tx.wheelchair.update({ where: { id: chair.id }, data: { condition: 'ready' } });
      await writeAudit(tx, {
        actorId,
        action: 'repair.undone',
        entityType: 'wheelchair',
        entityId: chair.id,
        after: { chair: formatAssetCode(chair.assetNumber), repairId: open.id },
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
      };
    });
  }
}
