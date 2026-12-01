import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ASSIGNMENT_MESSAGES,
  ASSIGNMENT_MOVE_REASONS,
  chairAssignProblem,
  formatAssetCode,
  formatPatientName,
  type AssignmentResult,
  type TransferResult,
  type Condition,
} from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { PATIENT_MESSAGES } from '../patients/patients.service.ts';
import { receiveRequestOnAssign } from '../chair-requests/chair-requests.service.ts';
import { notifyMatchingChair } from '../notifications/notify.ts';
import { syncRepairWithCondition } from '../repairs/repair-records.ts';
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
  assignments: { where: { endedAt: null }, select: { id: true, patientId: true } },
} satisfies Prisma.WheelchairSelect;
type ChairState = Prisma.WheelchairGetPayload<{ select: typeof chairSelect }>;

const patientInclude = {
  department: { include: { location: true } },
  assignments: { where: { endedAt: null }, select: { id: true, wheelchairId: true } },
} satisfies Prisma.PatientInclude;
type PatientState = Prisma.PatientGetPayload<{ include: typeof patientInclude }>;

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
  private static async start(tx: Tx, actorId: string, chair: ChairState, patient: PatientState, note: string | null, reason: string, at: Date) {
    await tx.assignment.create({ data: { wheelchairId: chair.id, patientId: patient.id, startedAt: at, assignedById: actorId, startNote: note } });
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
  async assign(actorId: string, input: { wheelchairId: string; patientId: string; note: string | null; receiveRequestId?: string | null }): Promise<AssignmentResult> {
    return this.run(async (tx) => {
      // Validate the ids before locking (a failed query would abort the transaction).
      await AssignmentsService.chair(tx, input.wheelchairId);
      await AssignmentsService.patient(tx, input.patientId);
      await AssignmentsService.lockChairs(tx, [input.wheelchairId]);
      await AssignmentsService.lockPatient(tx, input.patientId);
      const chair = await AssignmentsService.chair(tx, input.wheelchairId);
      const patient = await AssignmentsService.patient(tx, input.patientId);

      AssignmentsService.assertPatientCanReceive(patient);
      if (patient.assignments.length > 0) throw new ConflictException(ASSIGNMENT_MESSAGES.patientHasChair);
      AssignmentsService.assertAssignable(chair);

      // No earlier chair = no name label yet (a new one is offered for printing).
      const firstChair = (await tx.assignment.count({ where: { patientId: patient.id } })) === 0;
      const at = new Date();
      await AssignmentsService.start(tx, actorId, chair, patient, input.note, ASSIGNMENT_MOVE_REASONS.assigned, at);
      await receiveRequestOnAssign(tx, input.receiveRequestId ?? null, patient.id, actorId);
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
        },
      });
      return AssignmentsService.result(patient, chair, null, firstChair);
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
      const patient = await AssignmentsService.patient(tx, patientId);

      await AssignmentsService.end(tx, actorId, active.id, chair, patient, values, ASSIGNMENT_MOVE_REASONS.returned, new Date());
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
   * "החלפת כיסא": the patient's chair goes back to storage (like a return) and
   * another available chair is assigned – both or nothing.
   */
  async replace(
    actorId: string,
    patientId: string,
    input: ReturnValues & { wheelchairId: string; receiveRequestId?: string | null },
  ): Promise<AssignmentResult> {
    return this.run(async (tx) => {
      const before = await AssignmentsService.patient(tx, patientId);
      const oldChairId = before.assignments[0]?.wheelchairId;
      if (!oldChairId) throw new ConflictException(ASSIGNMENT_MESSAGES.patientNoChair);
      if (oldChairId === input.wheelchairId) throw new ConflictException(ASSIGNMENT_MESSAGES.sameChair);
      await AssignmentsService.chair(tx, input.wheelchairId);
      const storage = await AssignmentsService.storage(tx, input.storageLocationId);

      await AssignmentsService.lockChairs(tx, [oldChairId, input.wheelchairId]);
      await AssignmentsService.lockPatient(tx, patientId);
      const patient = await AssignmentsService.patient(tx, patientId);
      const active = patient.assignments[0];
      if (!active || active.wheelchairId !== oldChairId) throw new ConflictException(ASSIGNMENT_MESSAGES.chairTaken);
      AssignmentsService.assertPatientCanReceive(patient);
      const oldChair = await AssignmentsService.chair(tx, oldChairId);
      const newChair = await AssignmentsService.chair(tx, input.wheelchairId);
      AssignmentsService.assertAssignable(newChair);

      const at = new Date();
      await AssignmentsService.end(tx, actorId, active.id, oldChair, patient, input, ASSIGNMENT_MOVE_REASONS.replacedOut, at);
      await AssignmentsService.start(tx, actorId, newChair, patient, input.note, ASSIGNMENT_MOVE_REASONS.replacedIn, at);
      await receiveRequestOnAssign(tx, input.receiveRequestId ?? null, patient.id, actorId);
      await writeAudit(tx, {
        actorId,
        action: 'assignment.replaced',
        entityType: 'patient',
        entityId: patient.id,
        before: { chair: formatAssetCode(oldChair.assetNumber) },
        after: {
          chair: formatAssetCode(newChair.assetNumber),
          oldChairStorage: storage.name,
          oldChairCondition: input.condition,
          note: input.note,
        },
      });
      return AssignmentsService.result(patient, newChair, {
        wheelchairId: oldChair.id,
        assetCode: formatAssetCode(oldChair.assetNumber),
        storageName: storage.name,
        condition: input.condition,
      });
    });
  }

  /**
   * "העברת כיסא" (4c, the assignment board): an assigned chair goes from its
   * patient (A) to another patient (B) in one step. A is left without a chair.
   * If B already has a chair, B's old chair goes back to storage (storage room +
   * fine / needs repair, like a return). Both or nothing.
   */
  async transfer(
    actorId: string,
    input: { wheelchairId: string; toPatientId: string; storageLocationId: string | null; condition: Condition | null; note: string | null },
  ): Promise<TransferResult> {
    return this.run(async (tx) => {
      // Validate before locking (a failed query would abort the transaction).
      const before = await AssignmentsService.chair(tx, input.wheelchairId);
      const fromId = before.assignments[0]?.patientId;
      if (!fromId) throw new ConflictException(ASSIGNMENT_MESSAGES.chairNotAssigned);
      if (fromId === input.toPatientId) throw new ConflictException(ASSIGNMENT_MESSAGES.samePatient);
      const targetBefore = await AssignmentsService.patient(tx, input.toPatientId);
      const oldChairId = targetBefore.assignments[0]?.wheelchairId ?? null;

      await AssignmentsService.lockChairs(tx, oldChairId ? [input.wheelchairId, oldChairId] : [input.wheelchairId]);
      for (const id of [fromId, input.toPatientId].sort()) await AssignmentsService.lockPatient(tx, id);

      // Re-read on the locked rows: someone may have changed them meanwhile.
      const chair = await AssignmentsService.chair(tx, input.wheelchairId);
      const active = chair.assignments[0];
      if (!active || active.patientId !== fromId) throw new ConflictException(ASSIGNMENT_MESSAGES.chairTaken);
      const from = await AssignmentsService.patient(tx, fromId);
      const to = await AssignmentsService.patient(tx, input.toPatientId);
      if ((to.assignments[0]?.wheelchairId ?? null) !== oldChairId) throw new ConflictException(ASSIGNMENT_MESSAGES.chairTaken);
      AssignmentsService.assertPatientCanReceive(to);
      if (chair.condition === 'in_repair') throw new ConflictException(ASSIGNMENT_MESSAGES.chairInRepair);

      let storageName: string | null = null;
      if (oldChairId) {
        if (!input.storageLocationId || !input.condition) throw fieldError('storageLocationId', ASSIGNMENT_MESSAGES.oldChairFieldsMissing);
        storageName = (await AssignmentsService.storage(tx, input.storageLocationId)).name;
      }
      // The target had no chair before at all → no name label yet.
      const firstChair = (await tx.assignment.count({ where: { patientId: to.id } })) === 0;

      const at = new Date();
      // A: ends without a return (the chair does not go to storage, it goes to B).
      await tx.assignment.update({ where: { id: active.id }, data: { endedAt: at, endedById: actorId, endNote: input.note } });
      let oldChair: ChairState | null = null;
      if (oldChairId) {
        oldChair = await AssignmentsService.chair(tx, oldChairId);
        await AssignmentsService.end(
          tx,
          actorId,
          to.assignments[0]!.id,
          oldChair,
          to,
          { storageLocationId: input.storageLocationId!, condition: input.condition!, note: input.note },
          ASSIGNMENT_MOVE_REASONS.replacedOut,
          at,
        );
      }
      await tx.assignment.create({ data: { wheelchairId: chair.id, patientId: to.id, startedAt: at, assignedById: actorId, startNote: input.note } });
      await tx.locationEvent.create({
        data: {
          wheelchairId: chair.id,
          fromLocationId: from.department.location?.id ?? null,
          toLocationId: to.department.location!.id,
          at,
          reason: ASSIGNMENT_MOVE_REASONS.transferred,
          actorId,
        },
      });
      await writeAudit(tx, {
        actorId,
        action: 'assignment.transferred',
        entityType: 'wheelchair',
        entityId: chair.id,
        before: { patientId: from.id, department: from.department.name },
        after: {
          patientId: to.id,
          department: to.department.name,
          ...(oldChair ? { oldChair: formatAssetCode(oldChair.assetNumber), oldChairStorage: storageName, oldChairCondition: input.condition } : {}),
          note: input.note,
        },
      });
      const returned = oldChair
        ? { wheelchairId: oldChair.id, assetCode: formatAssetCode(oldChair.assetNumber), storageName: storageName!, condition: input.condition! }
        : null;
      return {
        ...AssignmentsService.result(to, chair, returned, firstChair),
        fromPatient: { id: from.id, displayName: formatPatientName(from) },
      };
    });
  }
}
