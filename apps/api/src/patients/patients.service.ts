import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  cleanNameAuto,
  deriveWheelchairStatus,
  DUPLICATE_PATIENT_NAME,
  duplicatePatientNameMessage,
  formatAssetCode,
  formatEnglishName,
  formatPatientName,
  NAME_PART_REQUIRED,
  type PatientNamesInput,
  type PatientPresence,
  type NameLabelPatient,
  formatSeatSize,
  PATIENT_MOVE_REASON,
  PATIENT_VIEW_MERGE_MINUTES,
  PATIENT_VIEWS_SHOWN,
  type PatientViews,
  patientFormSchema,
  type PatientDetail,
  type PatientFormValues,
  type PatientListItem,
  type PatientQuery,
  PRIVATE_CHAIR_MESSAGES,
} from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import { activeRequestInclude, activeRequestView, activeRequestWhere } from '../chair-requests/chair-requests.service.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { SYSTEM_ACTOR } from '../wheelchairs/wheelchair-views.ts';

type Tx = Prisma.TransactionClient;

export const PATIENT_MESSAGES = {
  notFound: 'המטופל/ת לא נמצא/ה.',
  departmentMissing: 'יש לבחור מחלקה פעילה מהרשימה.',
  accessoryMissing: 'יש לבחור ציוד נלווה מהרשימה.',
  fitModelMissing: 'יש לבחור דגם מהרשימה.',
  fitSeatSizeMissing: 'יש לבחור מידה מהרשימה.',
} as const;

const fieldError = (path: string, message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ path, message }] });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string | undefined): v is string => !!v && UUID.test(v);
const NO_MATCH = '00000000-0000-0000-0000-000000000000';

const patientInclude = {
  department: true,
  assignments: {
    where: { endedAt: null },
    include: {
      wheelchair: {
        select: { id: true, assetNumber: true, lifecycle: true, condition: true, ownership: true, model: { select: { name: true } }, seatSize: true },
      },
    },
  },
  chairRequests: { where: activeRequestWhere, include: activeRequestInclude, take: 1 },
  accessories: { include: { accessoryType: true } },
  fitModel: { select: { id: true, name: true } },
  fitSeatSize: { select: { id: true, widthCm: true, depthCm: true } },
} satisfies Prisma.PatientInclude;
type PatientRow = Prisma.PatientGetPayload<{ include: typeof patientInclude }>;

type ChairRow = PatientRow['assignments'][number]['wheelchair'];
const chairSummary = (chair: ChairRow) => ({
  id: chair.id,
  assetCode: formatAssetCode(chair.assetNumber),
  modelName: chair.model.name,
  seatSizeLabel: formatSeatSize(chair.seatSize),
  status: deriveWheelchairStatus({ lifecycle: chair.lifecycle, condition: chair.condition, hasActiveAssignment: true }),
  ownership: chair.ownership,
});

function toListItem(p: PatientRow): PatientListItem {
  // The patient's own chair; a temporary one (private chair in repair) is shown separately.
  const chair = p.assignments.find((a) => !a.temporary)?.wheelchair;
  const temporary = p.assignments.find((a) => a.temporary)?.wheelchair;
  return {
    id: p.id,
    firstName: p.firstName,
    lastName: p.lastName,
    displayName: formatPatientName(p),
    firstNameEn: p.firstNameEn,
    lastNameEn: p.lastNameEn,
    departmentId: p.departmentId,
    departmentName: p.department.name,
    active: p.active,
    presence: p.presence,
    currentChair: chair ? chairSummary(chair) : null,
    temporaryChair: temporary ? chairSummary(temporary) : null,
    nameAuto: { firstName: p.firstNameAuto, lastName: p.lastNameAuto, firstNameEn: p.firstNameEnAuto, lastNameEn: p.lastNameEnAuto },
    activeRequest: p.chairRequests[0] ? activeRequestView(p.chairRequests[0]) : null,
    waitingSince: p.waitingSince?.toISOString() ?? null,
    accessories: p.accessories
      .map((a) => ({ id: a.accessoryType.id, name: a.accessoryType.name, active: a.accessoryType.active }))
      .sort((a, b) => a.name.localeCompare(b.name, 'he')),
    createdAt: p.createdAt.toISOString(),
    fit:
      p.fitModel || p.fitSeatSize
        ? {
            modelId: p.fitModel?.id ?? null,
            modelName: p.fitModel?.name ?? null,
            seatSizeId: p.fitSeatSize?.id ?? null,
            seatSizeLabel: p.fitSeatSize ? formatSeatSize(p.fitSeatSize) : null,
          }
        : null,
  };
}

/** Each typed word must match a first or last name, in Hebrew or English ("כהן דנה" finds Dana Cohen). */
export function patientSearchWhere(q: string): Prisma.PatientWhereInput {
  const words = q.trim().split(/\s+/).filter(Boolean);
  const like = (w: string) => ({ contains: w, mode: 'insensitive' as const });
  return {
    AND: words.map((w) => ({
      OR: [{ firstName: like(w) }, { lastName: like(w) }, { firstNameEn: like(w) }, { lastNameEn: like(w) }],
    })),
  };
}

type Snapshot = {
  firstName: string | null;
  lastName: string | null;
  firstNameEn: string | null;
  lastNameEn: string | null;
  departmentId: string;
  active: boolean;
  presence: PatientPresence;
  /** "Suggested automatically, not checked" per part (cleaned: only for a part with a value). */
  firstNameAuto: boolean;
  lastNameAuto: boolean;
  firstNameEnAuto: boolean;
  lastNameEnAuto: boolean;
};
const snapshot = (v: Omit<Snapshot, 'firstNameAuto' | 'lastNameAuto' | 'firstNameEnAuto' | 'lastNameEnAuto'> & {
  nameAuto?: PatientFormValues['nameAuto'];
  firstNameAuto?: boolean;
  lastNameAuto?: boolean;
  firstNameEnAuto?: boolean;
  lastNameEnAuto?: boolean;
}): Snapshot => {
  const names = { firstName: v.firstName, lastName: v.lastName, firstNameEn: v.firstNameEn, lastNameEn: v.lastNameEn };
  const auto = cleanNameAuto(
    names,
    v.nameAuto ?? { firstName: !!v.firstNameAuto, lastName: !!v.lastNameAuto, firstNameEn: !!v.firstNameEnAuto, lastNameEn: !!v.lastNameEnAuto },
  );
  return {
    ...names,
    departmentId: v.departmentId,
    // `active` always follows presence (CHECK in SQL).
    active: v.presence !== 'left',
    presence: v.presence,
    firstNameAuto: auto.firstName,
    lastNameAuto: auto.lastName,
    firstNameEnAuto: auto.firstNameEn,
    lastNameEnAuto: auto.lastNameEn,
  };
};

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PatientQuery): Promise<PatientListItem[]> {
    const status = query.status ?? 'active';
    const rows = await this.prisma.patient.findMany({
      where: {
        ...(query.q?.trim() ? patientSearchWhere(query.q) : {}),
        ...(query.departmentId ? { departmentId: isUuid(query.departmentId) ? query.departmentId : NO_MATCH } : {}),
        // "המחלקות שלי" (together with a single department, both apply).
        ...(query.departmentIds?.length ? { AND: [{ departmentId: { in: query.departmentIds.filter(isUuid) } }] } : {}),
        ...(status === 'all' ? {} : { active: status === 'active' }),
      },
      include: patientInclude,
      orderBy: [{ lastName: { sort: 'asc', nulls: 'last' } }, { lastNameEn: 'asc' }, { firstName: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    });
    return rows.map(toListItem);
  }

  private async findOrThrow(db: Tx | PrismaService, id: string): Promise<PatientRow> {
    const row = isUuid(id) ? await db.patient.findUnique({ where: { id }, include: patientInclude }) : null;
    if (!row) throw new NotFoundException(PATIENT_MESSAGES.notFound);
    return row;
  }

  /** Phase 6d: one row per opening; the same person again within a few minutes is the same opening. */
  private async recordView(patientId: string, userId: string): Promise<void> {
    const since = new Date(Date.now() - PATIENT_VIEW_MERGE_MINUTES * 60_000);
    const recent = await this.prisma.patientView.findFirst({ where: { patientId, userId, viewedAt: { gte: since } }, select: { id: true } });
    if (!recent) await this.prisma.patientView.create({ data: { patientId, userId } });
  }

  /** "מי צפה בדף": newest first. */
  async views(id: string): Promise<PatientViews> {
    await this.findOrThrow(this.prisma, id);
    const [total, rows] = await Promise.all([
      this.prisma.patientView.count({ where: { patientId: id } }),
      this.prisma.patientView.findMany({
        where: { patientId: id },
        orderBy: { viewedAt: 'desc' },
        take: PATIENT_VIEWS_SHOWN,
        select: { viewedAt: true, user: { select: { fullName: true, role: true } } },
      }),
    ]);
    return { total, items: rows.map((r) => ({ userName: r.user.fullName, role: r.user.role, viewedAt: r.viewedAt.toISOString() })) };
  }

  async detail(id: string, viewerId: string | null = null): Promise<PatientDetail> {
    const row = await this.findOrThrow(this.prisma, id);
    if (viewerId) await this.recordView(id, viewerId);
    const assignments = await this.prisma.assignment.findMany({
      where: { patientId: id },
      include: {
        wheelchair: { select: { id: true, assetNumber: true, model: { select: { name: true } }, seatSize: true } },
        assignedBy: { select: { fullName: true } },
        endedBy: { select: { fullName: true } },
      },
      orderBy: { startedAt: 'desc' },
    });
    return {
      ...toListItem(row),
      assignments: assignments.map((a) => ({
        id: a.id,
        wheelchairId: a.wheelchair.id,
        assetCode: formatAssetCode(a.wheelchair.assetNumber),
        modelName: a.wheelchair.model.name,
        seatSizeLabel: formatSeatSize(a.wheelchair.seatSize),
        startedAt: a.startedAt.toISOString(),
        endedAt: a.endedAt?.toISOString() ?? null,
        assignedBy: a.assignedBy?.fullName ?? SYSTEM_ACTOR,
        endedBy: a.endedAt ? (a.endedBy?.fullName ?? SYSTEM_ACTOR) : null,
        startNote: a.startNote,
        endNote: a.endNote,
        endCondition: a.endCondition,
      })),
    };
  }

  private async assertDepartment(tx: Tx, departmentId: string) {
    const department = isUuid(departmentId)
      ? await tx.department.findUnique({ where: { id: departmentId }, include: { location: true } })
      : null;
    if (!department || !department.active || !department.location) {
      const message = PATIENT_MESSAGES.departmentMissing;
      throw new BadRequestException({ statusCode: 400, message, errors: [{ path: 'departmentId', message }] });
    }
    return department;
  }

  /**
   * Replaces the patient's accessories (4R-e). Only accessories that are active, or that the
   * patient already has (a deactivated one may stay). Returns the names before / after for
   * the audit log, or null when nothing changed.
   */
  private async setAccessories(tx: Tx, patientId: string, ids: string[]): Promise<{ before: string[]; after: string[] } | null> {
    const wanted = [...new Set(ids)];
    const current = await tx.patientAccessory.findMany({ where: { patientId }, include: { accessoryType: true } });
    const currentIds = new Set(current.map((c) => c.accessoryTypeId));
    if (currentIds.size === wanted.length && wanted.every((x) => currentIds.has(x))) return null;
    const found = wanted.length ? await tx.accessoryType.findMany({ where: { id: { in: wanted.filter(isUuid) } } }) : [];
    const ok = found.filter((a) => a.active || currentIds.has(a.id));
    if (ok.length !== wanted.length) {
      throw new BadRequestException({ statusCode: 400, message: PATIENT_MESSAGES.accessoryMissing, errors: [{ path: 'accessoryIds', message: PATIENT_MESSAGES.accessoryMissing }] });
    }
    await tx.patientAccessory.deleteMany({ where: { patientId, accessoryTypeId: { notIn: wanted } } });
    await tx.patientAccessory.createMany({ data: wanted.filter((x) => !currentIds.has(x)).map((accessoryTypeId) => ({ patientId, accessoryTypeId })) });
    const names = (list: Array<{ name: string }>) => list.map((a) => a.name).sort((a, b) => a.localeCompare(b, 'he'));
    return { before: names(current.map((c) => c.accessoryType)), after: names(found) };
  }

  /**
   * "מתאים ל…" (2026-12-09): sets the model / seat size sent (undefined = unchanged, null = none).
   * Only active catalog rows, or the ones the patient already has. Returns the names before / after
   * for the audit log, or null when nothing changed.
   */
  private async setFit(
    tx: Tx,
    patientId: string,
    current: { fitModelId: string | null; fitSeatSizeId: string | null },
    wanted: { fitModelId?: string | null; fitSeatSizeId?: string | null },
  ): Promise<{ before: { model: string | null; seatSize: string | null }; after: { model: string | null; seatSize: string | null } } | null> {
    const modelId = wanted.fitModelId === undefined ? current.fitModelId : wanted.fitModelId;
    const seatSizeId = wanted.fitSeatSizeId === undefined ? current.fitSeatSizeId : wanted.fitSeatSizeId;
    if (modelId === current.fitModelId && seatSizeId === current.fitSeatSizeId) return null;
    const ids = (x: Array<string | null>) => x.filter((v): v is string => isUuid(v ?? undefined));
    const models = await tx.wheelchairModel.findMany({ where: { id: { in: ids([modelId, current.fitModelId]) } } });
    const sizes = await tx.seatSize.findMany({ where: { id: { in: ids([seatSizeId, current.fitSeatSizeId]) } } });
    const model = models.find((m) => m.id === modelId);
    const size = sizes.find((z) => z.id === seatSizeId);
    if (modelId && (!model || (!model.active && modelId !== current.fitModelId))) throw fieldError('fitModelId', PATIENT_MESSAGES.fitModelMissing);
    if (seatSizeId && (!size || (!size.active && seatSizeId !== current.fitSeatSizeId))) throw fieldError('fitSeatSizeId', PATIENT_MESSAGES.fitSeatSizeMissing);
    await tx.patient.update({ where: { id: patientId }, data: { fitModelId: modelId, fitSeatSizeId: seatSizeId } });
    const label = (m: string | null, z: string | null) => ({
      model: m ? (models.find((x) => x.id === m)?.name ?? null) : null,
      seatSize: z ? ((v) => (v ? formatSeatSize(v) : null))(sizes.find((x) => x.id === z)) : null,
    });
    return { before: label(current.fitModelId, current.fitSeatSizeId), after: label(modelId, seatSizeId) };
  }

  /**
   * Same first + last name as another patient who is in the institution: a
   * warning (409, code DUPLICATE_PATIENT_NAME) unless the user chose to continue.
   */
  private async warnSameName(tx: Tx, values: PatientFormValues, exceptId?: string) {
    // Compared on the Hebrew name (when both parts are there).
    if (values.allowDuplicateName || !values.active || !values.firstName || !values.lastName) return;
    const same = await tx.patient.findMany({
      where: {
        active: true,
        firstName: { equals: values.firstName, mode: 'insensitive' },
        lastName: { equals: values.lastName, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      include: { department: true },
    });
    if (same.length > 0) {
      const departments = [...new Set(same.map((p) => p.department.name))];
      throw new ConflictException({ statusCode: 409, code: DUPLICATE_PATIENT_NAME, message: duplicatePatientNameMessage(departments) });
    }
  }

  /**
   * Data for name labels (no medical data, no ID): name, department, English
   * name and the patient's accessories (4R-e). Unknown ids are skipped;
   * sorted by department, then name.
   */
  async nameLabels(ids: string[]): Promise<NameLabelPatient[]> {
    const rows = await this.prisma.patient.findMany({
      where: { id: { in: [...new Set(ids)].filter(isUuid) } },
      include: {
        department: true,
        accessories: { include: { accessoryType: true } },
      },
      orderBy: [{ department: { sortOrder: 'asc' } }, { lastName: { sort: 'asc', nulls: 'last' } }, { firstName: { sort: 'asc', nulls: 'last' } }],
    });
    return rows.map((p) => ({
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      firstNameEn: p.firstNameEn,
      lastNameEn: p.lastNameEn,
      displayName: formatPatientName(p),
      departmentName: p.department.name,
      englishName: formatEnglishName(p),
      firstNameEnAuto: p.firstNameEnAuto,
      lastNameEnAuto: p.lastNameEnAuto,
      accessories: p.accessories
        .map((a) => a.accessoryType.name)
        .sort((a, b) => a.localeCompare(b, 'he')),
    }));
  }

  /**
   * Completes a patient's name in the other language (from the name-label print
   * screen): only the fields sent change; the name rule still holds. A part sent was
   * checked by a person, so it is no longer an automatic suggestion.
   */
  async updateNames(actorId: string, id: string, input: PatientNamesInput): Promise<PatientListItem> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.findOrThrow(tx, id);
      const before = snapshot(current);
      const sent = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
      const after: Snapshot = snapshot({
        ...before,
        ...sent,
        firstNameAuto: before.firstNameAuto && !('firstName' in sent),
        lastNameAuto: before.lastNameAuto && !('lastName' in sent),
        firstNameEnAuto: before.firstNameEnAuto && !('firstNameEn' in sent),
        lastNameEnAuto: before.lastNameEnAuto && !('lastNameEn' in sent),
      });
      if (!after.firstName && !after.firstNameEn) throw fieldError('firstName', NAME_PART_REQUIRED.firstName);
      if (!after.lastName && !after.lastNameEn) throw fieldError('lastName', NAME_PART_REQUIRED.lastName);
      const changed = (Object.keys(after) as Array<keyof Snapshot>).filter((k) => before[k] !== after[k]);
      if (changed.length === 0) return;
      await tx.patient.update({ where: { id }, data: Object.fromEntries(changed.map((k) => [k, after[k]])) });
      await writeAudit(tx, {
        actorId,
        action: 'patient.updated',
        entityType: 'patient',
        entityId: id,
        before: Object.fromEntries(changed.map((k) => [k, before[k]])),
        after: Object.fromEntries(changed.map((k) => [k, after[k]])),
      });
    });
    return toListItem(await this.findOrThrow(this.prisma, id));
  }

  async create(actorId: string, raw: unknown): Promise<PatientListItem> {
    const values = new ZodValidationPipe(patientFormSchema).transform(raw);
    const id = await this.prisma.$transaction(async (tx) => {
      await this.assertDepartment(tx, values.departmentId);
      await this.warnSameName(tx, values);
      const created = await tx.patient.create({ data: snapshot(values) });
      const accessories = await this.setAccessories(tx, created.id, values.accessoryIds ?? []);
      const fit = await this.setFit(tx, created.id, { fitModelId: null, fitSeatSizeId: null }, values);
      await writeAudit(tx, {
        actorId,
        action: 'patient.created',
        entityType: 'patient',
        entityId: created.id,
        after: { ...snapshot(values), ...(accessories ? { accessories: accessories.after } : {}), ...(fit ? { fit: fit.after } : {}) },
      });
      return created.id;
    });
    return toListItem(await this.findOrThrow(this.prisma, id));
  }

  /**
   * Saves the patient form. A new department means the patient moved: the
   * assigned chair moves with them (its location is derived from the assignment),
   * which is recorded in the chair's movement history and in the audit log.
   */
  async update(actorId: string, id: string, raw: unknown): Promise<PatientListItem> {
    const values = new ZodValidationPipe(patientFormSchema).transform(raw);
    await this.prisma.$transaction(async (tx) => {
      const current = await this.findOrThrow(tx, id);
      const moved = values.departmentId !== current.departmentId;
      const target = moved ? await this.assertDepartment(tx, values.departmentId) : null;
      const renamed = values.firstName !== current.firstName || values.lastName !== current.lastName;
      const returning = values.active && !current.active;
      if (renamed || returning) await this.warnSameName(tx, values, id);

      const before = snapshot(current);
      const after = snapshot(values);
      const changed = (Object.keys(after) as Array<keyof Snapshot>).filter((k) => before[k] !== after[k]);
      // "ציוד נלווה" (4R-e): sent = replace the set; missing = unchanged.
      const accessories = values.accessoryIds === undefined ? null : await this.setAccessories(tx, id, values.accessoryIds);
      // "מתאים ל…": sent = set; missing = unchanged.
      const fit = await this.setFit(tx, id, current, values);
      if (changed.length === 0 && !accessories && !fit) return;

      if (changed.length) await tx.patient.update({ where: { id }, data: after });
      await writeAudit(tx, {
        actorId,
        action: 'patient.updated',
        entityType: 'patient',
        entityId: id,
        before: {
          ...Object.fromEntries(changed.map((k) => [k, before[k]])),
          ...(accessories ? { accessories: accessories.before } : {}),
          ...(fit ? { fit: fit.before } : {}),
        },
        after: {
          ...Object.fromEntries(changed.map((k) => [k, after[k]])),
          ...(accessories ? { accessories: accessories.after } : {}),
          ...(fit ? { fit: fit.after } : {}),
        },
      });

      // Left the institution with a PRIVATE chair: the chair leaves with them (4R-e) – the
      // assignment ends and the chair is retired with the reason; nothing is deleted.
      const ownChair = current.assignments.find((a) => !a.temporary);
      if (values.presence === 'left' && current.presence !== 'left' && ownChair?.wheelchair.ownership === 'private') {
        const at = new Date();
        await tx.assignment.update({ where: { id: ownChair.id }, data: { endedAt: at, endedById: actorId } });
        await tx.wheelchair.update({
          where: { id: ownChair.wheelchair.id },
          data: { lifecycle: 'retired', retiredAt: at, retirementReason: PRIVATE_CHAIR_MESSAGES.leftWithOwner, storageLocationId: null },
        });
        await tx.repair.updateMany({ where: { wheelchairId: ownChair.wheelchair.id, closedAt: null }, data: { closedAt: at, closedById: actorId } });
        await writeAudit(tx, {
          actorId,
          action: 'wheelchair.retired',
          entityType: 'wheelchair',
          entityId: ownChair.wheelchair.id,
          before: { lifecycle: 'active', patientId: id },
          after: { lifecycle: 'retired', reason: PRIVATE_CHAIR_MESSAGES.leftWithOwner, automatic: true },
        });
        return;
      }

      const chairs = current.assignments.map((a) => a.wheelchair);
      const chair = chairs[0];
      if (moved && chair) {
        const fromLocation = await tx.location.findUnique({ where: { departmentId: current.departmentId } });
        // Every chair the patient has moves with them (also a temporary one).
        for (const extra of chairs.slice(1)) {
          await tx.locationEvent.create({
            data: { wheelchairId: extra.id, fromLocationId: fromLocation?.id ?? null, toLocationId: target!.location!.id, at: new Date(), reason: PATIENT_MOVE_REASON, actorId },
          });
        }
        await tx.locationEvent.create({
          data: {
            wheelchairId: chair.id,
            fromLocationId: fromLocation?.id ?? null,
            toLocationId: target!.location!.id,
            at: new Date(),
            reason: PATIENT_MOVE_REASON,
            actorId,
          },
        });
        await writeAudit(tx, {
          actorId,
          action: 'patient.moved',
          entityType: 'patient',
          entityId: id,
          before: { department: current.department.name },
          after: { department: target!.name, chair: formatAssetCode(chair.assetNumber) },
        });
      }
    });
    return toListItem(await this.findOrThrow(this.prisma, id));
  }
}
