import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  formatSeatSize,
  ASSIGNMENT_MESSAGES,
  ASSIGNMENT_MOVE_REASONS,
  chairAssignProblem,
  formatAssetCode,
  formatPatientName,
  type AssignmentResult,
  type ChainChairInput,
  type ChainResult,
  type Condition,
} from '@galgalook/shared';
import type { z } from 'zod';
import { writeAudit } from '../audit/write-audit.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { PATIENT_MESSAGES } from '../patients/patients.service.ts';
import { notifyMatchingChair } from '../notifications/notify.ts';
import { syncRepairWithCondition } from '../repairs/repair-records.ts';
import { fillFitFromChair } from '../patients/patient-fit.ts';
import { CHAIR_MESSAGES } from '../wheelchairs/wheelchairs.service.ts';

type Tx = Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string | undefined | null): v is string => !!v && UUID.test(v);

const fieldError = (path: string, message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ path, message }] });

const chairSelect = {
  id: true,
  assetNumber: true,
  lifecycle: true,
  condition: true,
  storageLocationId: true,
  ownership: true,
  model: { select: { name: true } },
  seatSize: { select: { widthCm: true, depthCm: true } },
  assignments: { where: { endedAt: null }, select: { id: true, patientId: true, temporary: true } },
} satisfies Prisma.WheelchairSelect;
type ChairState = Prisma.WheelchairGetPayload<{ select: typeof chairSelect }>;

const patientInclude = {
  department: { include: { location: true } },
  assignments: {
    where: { endedAt: null },
    select: { id: true, wheelchairId: true, temporary: true, wheelchair: { select: { ownership: true, condition: true } } },
  },
} satisfies Prisma.PatientInclude;
type PatientState = Prisma.PatientGetPayload<{ include: typeof patientInclude }>;

type ChainInput = {
  links: Array<{ patientId: string; wheelchairId: string }>;
  oldChair: { storageLocationId: string; condition: Condition } | null;
  /** "One door": P0's old chair to this patient (without a chair) instead of to storage. */
  oldChairTo?: string | null;
  note: string | null;
};
// Keeps the hand-written type in step with the schema output.
const _chainCheck: (v: z.output<typeof import('@galgalook/shared').chainChairSchema>) => ChainInput = (v) => v;
void _chainCheck;
export type { ChainChairInput };

export interface ReturnValues {
  storageLocationId: string;
  condition: Condition;
  note: string | null;
}

/**
 * Assign / return / replace (Phase 4a). Every change runs in ONE transaction:
 * the rows are locked first (chairs in id order, then the patient), the rules
 * are checked on the locked rows, and the movement history + audit log are
 * written together with the change. The partial unique indexes in SQL (one
 * active assignment per chair and per patient) are the last line of defence.
 */
@Injectable()
export class AssignmentsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- Locking + loading ----------

  /** Locks the chairs (id order – the same order everywhere, so two requests never wait on each other in a circle). */
  private static async lockChairs(tx: Tx, ids: string[]) {
    for (const id of [...new Set(ids)].sort()) {
      await tx.$queryRaw`SELECT id FROM wheelchairs WHERE id = ${id}::uuid FOR UPDATE`;
    }
  }

  private static async lockPatient(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM patients WHERE id = ${id}::uuid FOR UPDATE`;
  }

  private static async chair(tx: Tx, id: string): Promise<ChairState> {
    const chair = isUuid(id) ? await tx.wheelchair.findUnique({ where: { id }, select: chairSelect }) : null;
    if (!chair) throw new NotFoundException(CHAIR_MESSAGES.notFound);
    return chair;
  }

  private static async patient(tx: Tx, id: string): Promise<PatientState> {
    const patient = isUuid(id) ? await tx.patient.findUnique({ where: { id }, include: patientInclude }) : null;
    if (!patient) throw new NotFoundException(PATIENT_MESSAGES.notFound);
    return patient;
  }

  /** The chosen storage room must be an active storage location. */
  private static async storage(tx: Tx, id: string) {
    const location = isUuid(id) ? await tx.location.findUnique({ where: { id } }) : null;
    if (!location || location.type !== 'storage' || !location.active) throw fieldError('storageLocationId', ASSIGNMENT_MESSAGES.storageMissing);
    return location;
  }

  private static assertAssignable(chair: ChairState) {
    // A private chair is only ever with its owner (4R-e).
    if (chair.ownership === 'private') throw new ConflictException(ASSIGNMENT_MESSAGES.privateChair);
    const problem = chairAssignProblem({
      lifecycle: chair.lifecycle,
      condition: chair.condition,
      hasActiveAssignment: chair.assignments.length > 0,
    });
    if (problem) throw new ConflictException(problem);
  }

  /** A unique-index violation (someone else was faster) becomes the same 409 as the checks. */
  private async run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(work);
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException(ASSIGNMENT_MESSAGES.chairTaken);
      throw error;
    }
  }

  // ---------- Steps shared by the flows ----------

  /** Starts an assignment (chair leaves its storage room for the patient's department). */
  private static async start(tx: Tx, actorId: string, chair: ChairState, patient: PatientState, note: string | null, reason: string, at: Date, temporary = false) {
    await tx.assignment.create({ data: { wheelchairId: chair.id, patientId: patient.id, startedAt: at, assignedById: actorId, startNote: note, temporary } });
    // "מתאים ל…" is filled from the patient's own chair while empty (never from a temporary one).
    if (!temporary) await fillFitFromChair(tx, patient.id, chair.id);
    // Assigned: the location is the patient's department, so the chair keeps no storage room.
    await tx.wheelchair.update({ where: { id: chair.id }, data: { storageLocationId: null } });
    await tx.locationEvent.create({
      data: { wheelchairId: chair.id, fromLocationId: chair.storageLocationId, toLocationId: patient.department.location!.id, at, reason, actorId },
    });
  }

  /** Ends an assignment: the chair goes to the chosen storage room, fine or needing repair. */
  private static async end(
    tx: Tx,
    actorId: string,
    assignmentId: string,
    chair: ChairState,
    patient: PatientState,
    values: ReturnValues,
    reason: string,
    at: Date,
  ) {
    await tx.assignment.update({
      where: { id: assignmentId },
      data: { endedAt: at, endedById: actorId, endNote: values.note, endCondition: values.condition },
    });
    await tx.wheelchair.update({ where: { id: chair.id }, data: { storageLocationId: values.storageLocationId, condition: values.condition } });
    // Repair records follow the answer: 'צריך תיקון' opens one, 'הכיסא תקין' closes an open one.
    await syncRepairWithCondition(tx, { wheelchairId: chair.id, condition: values.condition, actorId, note: values.note, at });
    // Back in storage and fine: tell whoever waits for exactly this model + size.
    await notifyMatchingChair(tx, chair.id);
    await tx.locationEvent.create({
      data: {
        wheelchairId: chair.id,
        fromLocationId: patient.department.location?.id ?? null,
        toLocationId: values.storageLocationId,
        at,
        reason,
        actorId,
      },
    });
  }

  private static assertPatientCanReceive(patient: PatientState) {
    if (!patient.active) throw new ConflictException(ASSIGNMENT_MESSAGES.patientLeft);
    if (!patient.department.location) throw new ConflictException(PATIENT_MESSAGES.departmentMissing);
  }

  private static result(patient: PatientState, chair: ChairState | null, returned: AssignmentResult['returned'], firstChair = false): AssignmentResult {
    return {
      firstChair,
      patientId: patient.id,
      patientDisplayName: formatPatientName(patient),
      departmentName: patient.department.name,
      wheelchairId: chair?.id ?? null,
      assetCode: chair ? formatAssetCode(chair.assetNumber) : null,
      returned,
    };
  }

  // ---------- Flows ----------

  /** "שיוך": an available chair to a patient in the institution who has no chair. */
  async assign(actorId: string, input: { wheelchairId: string; patientId: string; note: string | null }): Promise<AssignmentResult> {
    return this.run(async (tx) => {
      // Validate the ids before locking (a failed query would abort the transaction).
      await AssignmentsService.chair(tx, input.wheelchairId);
      await AssignmentsService.patient(tx, input.patientId);
      await AssignmentsService.lockChairs(tx, [input.wheelchairId]);
      await AssignmentsService.lockPatient(tx, input.patientId);
      const chair = await AssignmentsService.chair(tx, input.wheelchairId);
      const patient = await AssignmentsService.patient(tx, input.patientId);

      AssignmentsService.assertPatientCanReceive(patient);
      // A patient whose PRIVATE chair is in repair may get ONE temporary institution chair
      // (after the 4R review); the private chair stays theirs. Otherwise: one chair per patient.
      const own = patient.assignments.find((a) => !a.temporary);
      let temporary = false;
      if (own) {
        const privateInRepair = own.wheelchair.ownership === 'private' && own.wheelchair.condition === 'in_repair';
        if (!privateInRepair) throw new ConflictException(own.wheelchair.ownership === 'private' ? ASSIGNMENT_MESSAGES.ownerHasPrivate : ASSIGNMENT_MESSAGES.patientHasChair);
        if (patient.assignments.some((a) => a.temporary)) throw new ConflictException(ASSIGNMENT_MESSAGES.temporaryOnlyInRepair);
        temporary = true;
      }
      AssignmentsService.assertAssignable(chair);

      // No earlier chair = no name label yet (a new one is offered for printing).
      const firstChair = !temporary && (await tx.assignment.count({ where: { patientId: patient.id } })) === 0;
      const at = new Date();
      await AssignmentsService.start(
        tx,
        actorId,
        chair,
        patient,
        input.note,
        temporary ? ASSIGNMENT_MOVE_REASONS.temporary : ASSIGNMENT_MOVE_REASONS.assigned,
        at,
        temporary,
      );
      await tx.patient.update({ where: { id: patient.id }, data: { waitingSince: null } });
      await writeAudit(tx, {
        actorId,
        action: 'assignment.created',
        entityType: 'wheelchair',
        entityId: chair.id,
        after: {
          chair: formatAssetCode(chair.assetNumber),
          patientId: patient.id,
          department: patient.department.name,
          note: input.note,
          ...(temporary ? { temporary: true } : {}),
        },
      });
      return { ...AssignmentsService.result(patient, chair, null, firstChair), ...(temporary ? { temporary: true } : {}) };
    });
  }

  /** "החזרה למחסן": ends the chair's assignment; storage room + fine / needs repair. */
  async returnChair(actorId: string, wheelchairId: string, values: ReturnValues): Promise<AssignmentResult> {
    return this.run(async (tx) => {
      const before = await AssignmentsService.chair(tx, wheelchairId);
      const patientId = before.assignments[0]?.patientId;
      if (!patientId) throw new ConflictException(ASSIGNMENT_MESSAGES.chairNotAssigned);
      const storage = await AssignmentsService.storage(tx, values.storageLocationId);
      await AssignmentsService.lockChairs(tx, [wheelchairId]);
      await AssignmentsService.lockPatient(tx, patientId);
      const chair = await AssignmentsService.chair(tx, wheelchairId);
      const active = chair.assignments[0];
      // Someone else returned (or replaced) it meanwhile.
      if (!active || active.patientId !== patientId) throw new ConflictException(ASSIGNMENT_MESSAGES.chairNotAssigned);
      if (chair.ownership === 'private') throw new ConflictException(ASSIGNMENT_MESSAGES.privateChair);
      const patient = await AssignmentsService.patient(tx, patientId);

      await AssignmentsService.end(tx, actorId, active.id, chair, patient, values, ASSIGNMENT_MOVE_REASONS.returned, new Date());
      // A temporary chair is back: the bell reminder about it is done (for every manager).
      if (active.temporary) {
        await tx.notification.updateMany({
          where: { kind: 'temporary_chair_return', wheelchairId: chair.id, resolvedAt: null },
          data: { resolvedAt: new Date(), resolvedById: actorId },
        });
      }
      await writeAudit(tx, {
        actorId,
        action: 'assignment.ended',
        entityType: 'wheelchair',
        entityId: chair.id,
        before: { patientId: patient.id, department: patient.department.name, condition: chair.condition },
        after: { storage: storage.name, condition: values.condition, note: values.note },
      });
      return AssignmentsService.result(patient, null, {
        wheelchairId: chair.id,
        assetCode: formatAssetCode(chair.assetNumber),
        storageName: storage.name,
        condition: values.condition,
      });
    });
  }

  /**
   * The transfer chain (2026-12-02, replaces "החלפת כיסא" and "העברת כיסא"): links[0].patient
   * (P0) gets links[0].chair; when a chair belonged to someone, that person must be the next
   * link's patient – or, after the last link, is left without a chair ("ממתין/ה לכיסא"). A
   * later link may also take P0's old chair. P0's old chair, when nobody takes it, goes back
   * to storage (oldChair: storage room + fine / needs repair). One transaction: every chair
   * and patient involved is locked (ids in order), the chain is re-checked on the locked rows,
   * then all old assignments end and the new ones start together.
   */
  async chain(actorId: string, input: ChainInput): Promise<ChainResult> {
    const patientIds = input.links.map((l) => l.patientId);
    const chairIds = input.links.map((l) => l.wheelchairId);
    if (new Set(patientIds).size !== patientIds.length || new Set(chairIds).size !== chairIds.length) {
      throw new ConflictException(ASSIGNMENT_MESSAGES.chainRepeat);
    }
    const oldChairTo = input.oldChairTo ?? null;
    if (oldChairTo && (input.oldChair || patientIds.includes(oldChairTo))) throw new ConflictException(ASSIGNMENT_MESSAGES.chainRepeat);
    return this.run(async (tx) => {
      // Validate every id before locking (a failed query would abort the transaction).
      const firstBefore = await AssignmentsService.patient(tx, patientIds[0]!);
      for (const id of patientIds.slice(1)) await AssignmentsService.patient(tx, id);
      if (oldChairTo) await AssignmentsService.patient(tx, oldChairTo);
      const holders: string[] = [];
      for (const id of chairIds) {
        const c = await AssignmentsService.chair(tx, id);
        if (c.assignments[0]) holders.push(c.assignments[0].patientId);
      }
      const oldChairId = firstBefore.assignments[0]?.wheelchairId ?? null;
      if (oldChairId && oldChairId === chairIds[0]) throw new ConflictException(ASSIGNMENT_MESSAGES.sameChair);
      const storage = input.oldChair ? await AssignmentsService.storage(tx, input.oldChair.storageLocationId) : null;

      await AssignmentsService.lockChairs(tx, oldChairId ? [...chairIds, oldChairId] : chairIds);
      const involved = [...new Set([...patientIds, ...holders, ...(oldChairTo ? [oldChairTo] : [])])];
      for (const id of [...involved].sort()) await AssignmentsService.lockPatient(tx, id);

      // ---- Re-check the whole chain on the locked rows. ----
      const patients = new Map<string, PatientState>();
      for (const id of involved) patients.set(id, await AssignmentsService.patient(tx, id));
      const chairs = new Map<string, ChairState>();
      for (const id of oldChairId ? [...chairIds, oldChairId] : chairIds) chairs.set(id, await AssignmentsService.chair(tx, id));
      const first = patients.get(patientIds[0]!)!;
      if ((first.assignments[0]?.wheelchairId ?? null) !== oldChairId) throw new ConflictException(ASSIGNMENT_MESSAGES.chainChanged);
      // A temporary chair (private chair in repair) and its patient stay out of chains.
      if ([...patients.values()].some((p) => p.assignments.some((a) => a.temporary)) || [...chairs.values()].some((c) => c.assignments.some((a) => a.temporary))) {
        throw new ConflictException(ASSIGNMENT_MESSAGES.temporaryInChain);
      }
      // An owner of a private chair gets no other chair while it is private (4R-e).
      if (oldChairId && chairs.get(oldChairId)!.ownership === 'private') throw new ConflictException(ASSIGNMENT_MESSAGES.ownerHasPrivate);

      const last = input.links.length - 1;
      let waiting: PatientState | null = null;
      const holderOf = (chairId: string) => chairs.get(chairId)!.assignments[0]?.patientId ?? null;
      for (const [i, link] of input.links.entries()) {
        const patient = patients.get(link.patientId)!;
        AssignmentsService.assertPatientCanReceive(patient);
        const chair = chairs.get(link.wheelchairId)!;
        if (chair.ownership === 'private') throw new ConflictException(ASSIGNMENT_MESSAGES.privateChair);
        if (chair.lifecycle === 'retired') throw new ConflictException(ASSIGNMENT_MESSAGES.chairRetired);
        if (chair.condition === 'in_repair') throw new ConflictException(ASSIGNMENT_MESSAGES.chairInRepair);
        // Every later patient is the one who held the previous chair.
        if (i > 0 && holderOf(input.links[i - 1]!.wheelchairId) !== link.patientId) throw new ConflictException(ASSIGNMENT_MESSAGES.chainChanged);
        const holder = holderOf(link.wheelchairId);
        if (holder === null || link.wheelchairId === oldChairId) {
          // From storage, or P0's old chair: the chain ends here.
          if (i !== last) throw new ConflictException(ASSIGNMENT_MESSAGES.chainChanged);
        } else if (i === last) {
          // Stopped: the holder is left without a chair (unless they already left the institution).
          if (patientIds.includes(holder)) throw new ConflictException(ASSIGNMENT_MESSAGES.chainChanged);
          const h = patients.get(holder)!;
          if (h.active) waiting = h;
        }
      }
      const oldChairUsed = oldChairId !== null && chairIds.includes(oldChairId);
      // The old chair to another patient: only someone without a chair, who may receive one.
      const receiver = oldChairTo ? patients.get(oldChairTo)! : null;
      if (receiver) {
        if (!oldChairId || oldChairUsed || holders.includes(receiver.id)) throw new ConflictException(ASSIGNMENT_MESSAGES.chainChanged);
        AssignmentsService.assertPatientCanReceive(receiver);
        if (receiver.assignments.length > 0) throw new ConflictException(ASSIGNMENT_MESSAGES.oldChairToHasChair);
      }
      if (oldChairId && !oldChairUsed && !receiver && (!input.oldChair || !storage)) throw fieldError('storageLocationId', ASSIGNMENT_MESSAGES.oldChairFieldsMissing);

      // ---- Write: end every old assignment first, then start the new ones (one active per chair / patient). ----
      const at = new Date();
      const firstChair = new Map<string, boolean>();
      for (const id of patientIds) firstChair.set(id, (await tx.assignment.count({ where: { patientId: id } })) === 0);
      const fromDepartment = new Map<string, string | null>();
      for (const id of chairIds) {
        const active = chairs.get(id)!.assignments[0];
        if (!active) continue;
        fromDepartment.set(id, patients.get(active.patientId)!.department.location?.id ?? null);
        await tx.assignment.update({ where: { id: active.id }, data: { endedAt: at, endedById: actorId, endNote: input.note } });
      }
      let returned: ChainResult['returned'] = null;
      if (receiver) {
        // Ends here like a transfer (no return); the new assignment starts with the others below.
        await tx.assignment.update({ where: { id: first.assignments[0]!.id }, data: { endedAt: at, endedById: actorId, endNote: input.note } });
      } else if (oldChairId && !oldChairUsed) {
        const oldChair = chairs.get(oldChairId)!;
        const values = { storageLocationId: input.oldChair!.storageLocationId, condition: input.oldChair!.condition, note: input.note };
        await AssignmentsService.end(tx, actorId, first.assignments[0]!.id, oldChair, first, values, ASSIGNMENT_MOVE_REASONS.replacedOut, at);
        returned = {
          wheelchairId: oldChair.id,
          assetCode: formatAssetCode(oldChair.assetNumber),
          storageName: storage!.name,
          condition: values.condition,
          patientDisplayName: formatPatientName(first),
        };
      }
      const steps: ChainResult['steps'] = [];
      for (const [i, link] of input.links.entries()) {
        const patient = patients.get(link.patientId)!;
        const chair = chairs.get(link.wheelchairId)!;
        const fromId = holderOf(link.wheelchairId);
        await tx.assignment.create({ data: { wheelchairId: chair.id, patientId: patient.id, startedAt: at, assignedById: actorId, startNote: input.note } });
        await fillFitFromChair(tx, patient.id, chair.id);
        await tx.wheelchair.update({ where: { id: chair.id }, data: { storageLocationId: null } });
        await tx.locationEvent.create({
          data: {
            wheelchairId: chair.id,
            fromLocationId: fromId ? (fromDepartment.get(chair.id) ?? null) : chair.storageLocationId,
            toLocationId: patient.department.location!.id,
            at,
            reason: fromId ? ASSIGNMENT_MOVE_REASONS.transferred : i === 0 && oldChairId ? ASSIGNMENT_MOVE_REASONS.replacedIn : ASSIGNMENT_MOVE_REASONS.assigned,
            actorId,
          },
        });
        // Whoever gets a chair is no longer waiting for one.
        await tx.patient.update({ where: { id: patient.id }, data: { waitingSince: null } });
        const previous = i === 0 ? oldChairId : input.links[i - 1]!.wheelchairId;
        steps.push({
          patientId: patient.id,
          patientDisplayName: formatPatientName(patient),
          departmentName: patient.department.name,
          wheelchairId: chair.id,
          assetCode: formatAssetCode(chair.assetNumber),
          modelName: chair.model.name,
          seatSizeLabel: formatSeatSize(chair.seatSize),
          fromPatient: fromId ? { id: fromId, displayName: formatPatientName(patients.get(fromId)!) } : null,
          previousAssetCode: previous ? formatAssetCode(chairs.get(previous)!.assetNumber) : null,
          firstChair: firstChair.get(patient.id)!,
        });
      }
      if (receiver && oldChairId) {
        const chair = chairs.get(oldChairId)!;
        await tx.assignment.create({ data: { wheelchairId: chair.id, patientId: receiver.id, startedAt: at, assignedById: actorId, startNote: input.note } });
        await fillFitFromChair(tx, receiver.id, chair.id);
        await tx.wheelchair.update({ where: { id: chair.id }, data: { storageLocationId: null } });
        await tx.locationEvent.create({
          data: {
            wheelchairId: chair.id,
            fromLocationId: first.department.location?.id ?? null,
            toLocationId: receiver.department.location!.id,
            at,
            reason: ASSIGNMENT_MOVE_REASONS.transferred,
            actorId,
          },
        });
        await tx.patient.update({ where: { id: receiver.id }, data: { waitingSince: null } });
        steps.push({
          patientId: receiver.id,
          patientDisplayName: formatPatientName(receiver),
          departmentName: receiver.department.name,
          wheelchairId: chair.id,
          assetCode: formatAssetCode(chair.assetNumber),
          modelName: chair.model.name,
          seatSizeLabel: formatSeatSize(chair.seatSize),
          fromPatient: { id: first.id, displayName: formatPatientName(first) },
          previousAssetCode: null,
          firstChair: (await tx.assignment.count({ where: { patientId: receiver.id, endedAt: { not: null } } })) === 0,
        });
      }
      if (waiting) await tx.patient.update({ where: { id: waiting.id }, data: { waitingSince: at } });
      await writeAudit(tx, {
        actorId,
        action: 'assignment.chain',
        entityType: 'patient',
        entityId: first.id,
        after: {
          steps: steps.map((s) => ({ chair: s.assetCode, patientId: s.patientId, department: s.departmentName, fromPatientId: s.fromPatient?.id ?? null })),
          waitingPatientId: waiting?.id ?? null,
          ...(returned ? { oldChair: returned.assetCode, oldChairStorage: returned.storageName, oldChairCondition: returned.condition } : {}),
          note: input.note,
        },
      });
      const lastChair = input.links[last]!.wheelchairId;
      return {
        steps,
        waiting: waiting ? { id: waiting.id, displayName: formatPatientName(waiting), assetCode: formatAssetCode(chairs.get(lastChair)!.assetNumber) } : null,
        returned,
      };
    });
  }

  /** "לא צריך/ה כיסא": the patient is no longer waiting for a chair (audited). */
  async clearWaiting(actorId: string, patientId: string): Promise<{ ok: true }> {
    await this.run(async (tx) => {
      const patient = await AssignmentsService.patient(tx, patientId);
      if (!patient.waitingSince) throw new ConflictException(ASSIGNMENT_MESSAGES.waitingNotNeeded);
      await tx.patient.update({ where: { id: patient.id }, data: { waitingSince: null } });
      await writeAudit(tx, {
        actorId,
        action: 'patient.waiting_cleared',
        entityType: 'patient',
        entityId: patient.id,
        before: { waitingSince: patient.waitingSince.toISOString() },
        after: { waitingSince: null },
      });
    });
    return { ok: true };
  }
}
