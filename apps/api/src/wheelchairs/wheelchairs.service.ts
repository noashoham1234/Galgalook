import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  assignedWheelchairFormSchema,
  compareSeatSizes,
  formatSeatSize,
  REPAIR_AVERAGE_WINDOW_DAYS,
  REPAIR_OVERDUE_DAYS,
  DEFAULT_PAGE_SIZE,
  URGENT_FROM,
  formatAssetCode,
  OPERATIONAL_STATUSES,
  isQrToken,
  parseChairCodeQuery,
  QR_NOT_FOUND_MESSAGE,
  RETIRE_ASSIGNED_MESSAGE,
  type QrLabelChair,
  type QrLookupResult,
  type QrRotateResult,
  WHEELCHAIR_STATUSES,
  wheelchairFormSchema,
  type Catalogs,
  type DashboardSummary,
  type Paginated,
  type Wheelchair,
  type WheelchairDetail,
  type WheelchairFormValues,
  type WheelchairListItem,
  type WheelchairQuery,
  type WheelchairStatus,
  type UserRole,
  PRIVATE_CHAIR_MESSAGES,
} from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import { patientSearchWhere } from '../patients/patients.service.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { receiveRequestsForNewChairs } from '../notifications/notify.ts';
import { openRepairRecord } from '../repairs/repair-records.ts';
import { fillFitFromChair } from '../patients/patient-fit.ts';
import {
  assignmentInclude,
  chairInclude,
  chairLocation,
  chairStatus,
  eventInclude,
  eventPatients,
  SYSTEM_ACTOR,
  toAssignmentView,
  toEventView,
  toListItem,
  toLocation,
  toWheelchair,
  type ChairRow,
} from './wheelchair-views.ts';

type Tx = Prisma.TransactionClient;

const DAY_MS = 24 * 60 * 60 * 1000;

export const CHAIR_MESSAGES = {
  notFound: 'הכיסא לא נמצא.',
  modelMissing: 'הדגם שנבחר אינו קיים. בחרו דגם מהרשימה.',
  sizeMissing: 'המידה שנבחרה אינה קיימת. בחרו מידה מהרשימה.',
  storageMissing: 'יש לבחור מחסן',
  accessoryMissing: 'אחד האביזרים שנבחרו אינו קיים.',
  alreadyRetired: 'הכיסא כבר הוצא משימוש.',
} as const;

/** Movement history reasons (same words as the demo data). */
export const MOVE_REASONS = {
  received: 'קליטה למלאי',
  storageMove: 'העברה בין מחסנים',
  /** A private chair arrives with its owner (4R-e). */
  privateReceived: 'קליטת כיסא פרטי למטופל/ת',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string | undefined): v is string => !!v && UUID.test(v);

/** 16 random bytes as URL-safe base64 (22 characters) – same format as the database default. */
export const newQrToken = () => randomBytes(16).toString('base64url');

const fieldError = (path: string, message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ path, message }] });

/** Fields recorded in the audit log when they change (before / after). */
const AUDITED_FIELDS = [
  'modelId',
  'seatSizeId',
  'condition',
  'storageLocationId',
  'manufacturer',
  'serialNumber',
  'acquisitionDate',
  'footrestType',
  'armrestType',
  'notes',
  'ownership',
  'ownerPatientId',
] as const;

/** The database filter for one displayed status (status is derived, never stored). */
function statusWhere(status: WheelchairStatus): Prisma.WheelchairWhereInput {
  switch (status) {
    case 'retired':
      return { lifecycle: 'retired' };
    case 'in_repair':
      return { lifecycle: 'active', condition: 'in_repair' };
    case 'assigned':
      return { lifecycle: 'active', condition: 'ready', assignments: { some: { endedAt: null } } };
    case 'available':
      return { lifecycle: 'active', condition: 'ready', assignments: { none: { endedAt: null } } };
  }
}

@Injectable()
export class WheelchairsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- Catalogs ----------

  async catalogs(): Promise<Catalogs> {
    const [models, seatSizes, accessories, departments, locations] = await Promise.all([
      this.prisma.wheelchairModel.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.seatSize.findMany({ where: { active: true } }),
      this.prisma.accessoryType.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
      this.prisma.department.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.location.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
    ]);
    return {
      models: models.map((m) => ({ id: m.id, name: m.name, sortOrder: m.sortOrder, active: m.active })),
      seatSizes: seatSizes
        .map((s) => ({ id: s.id, widthCm: s.widthCm, depthCm: s.depthCm, active: s.active }))
        .sort(compareSeatSizes),
      accessories: accessories.map((a) => ({ id: a.id, name: a.name, active: a.active })),
      departments: departments.map((d) => ({ id: d.id, name: d.name, active: d.active })),
      locations: locations.map(toLocation),
    };
  }

  // ---------- List ----------

  /** Search + filters, as one database filter. */
  private async listWhere(query: WheelchairQuery): Promise<{ where: Prisma.WheelchairWhereInput; exactWhere: Prisma.WheelchairWhereInput; exactNumber: number | null }> {
    const and: Prisma.WheelchairWhereInput[] = [];
    const q = query.q?.trim();
    const codeNumber = q ? parseChairCodeQuery(q) : null;

    if (q && codeNumber !== null) {
      // "5", "0005", "WC-5": every chair whose number contains these digits (or exact serial number).
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM wheelchairs
        WHERE asset_number::text LIKE ${`%${codeNumber}%`} OR lower(serial_number) = ${q.toLowerCase()}`;
      and.push({ id: { in: rows.map((r) => r.id) } });
    } else if (q) {
      and.push({
        OR: [
          { model: { name: { contains: q, mode: 'insensitive' } } },
          { manufacturer: { contains: q, mode: 'insensitive' } },
          { serialNumber: { contains: q, mode: 'insensitive' } },
          // The patient the chair is assigned to (name in any order, or internal ID).
          { assignments: { some: { endedAt: null, patient: patientSearchWhere(q) } } },
        ],
      });
    }

    if (query.statuses?.length) and.push({ OR: query.statuses.map(statusWhere) });
    if (query.modelId) and.push({ modelId: isUuid(query.modelId) ? query.modelId : { in: [] } });
    if (query.seatSizeIds?.length) and.push({ seatSizeId: { in: query.seatSizeIds.filter(isUuid) } });

    if (query.locationId) {
      const location = isUuid(query.locationId) ? await this.prisma.location.findUnique({ where: { id: query.locationId } }) : null;
      if (!location) and.push({ id: { in: [] } });
      else if (location.type === 'department') {
        // A department: chairs of its patients (also in repair).
        and.push({ lifecycle: 'active', assignments: { some: { endedAt: null, patient: { departmentId: location.departmentId! } } } });
      } else {
        // A storage room: unassigned, non-retired chairs kept there.
        and.push({ lifecycle: 'active', storageLocationId: location.id, assignments: { none: { endedAt: null } } });
      }
    }
    if (query.patientLeft) {
      // Still assigned to a patient who left the institution: to bring back to storage.
      and.push({ assignments: { some: { endedAt: null, patient: { active: false } } } });
    }
    if (query.privateOnly) and.push({ ownership: 'private' });
    if (query.myDepartmentIds?.length) {
      // "המחלקות שלי": hide chairs of patients in OTHER departments; storage-room and retired chairs stay.
      const mine = query.myDepartmentIds.filter(isUuid);
      and.push({ assignments: { none: { endedAt: null, patient: { departmentId: { notIn: mine } } } } });
    }
    // The exact code match may be a retired chair; the rest of the list hides them when asked.
    const exactWhere: Prisma.WheelchairWhereInput = and.length ? { AND: [...and] } : {};
    if (query.hideRetired) and.push({ lifecycle: 'active' });
    return { where: and.length ? { AND: and } : {}, exactWhere, exactNumber: codeNumber };
  }

  async list(query: WheelchairQuery): Promise<Paginated<WheelchairListItem>> {
    const { where, exactWhere, exactNumber } = await this.listWhere(query);
    const dir = query.sortDir === 'desc' ? 'desc' : 'asc';
    const orderBy: Prisma.WheelchairOrderByWithRelationInput[] =
      query.sortBy === 'seatSize'
        ? [{ seatSize: { widthCm: dir } }, { seatSize: { depthCm: dir } }, { assetNumber: 'asc' }]
        : [{ assetNumber: dir }];

    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    // The exact code match (WC-5 for "5") is always first – even a retired one; the rest follow the sort.
    const exact = exactNumber
      ? await this.prisma.wheelchair.findFirst({ where: { AND: [exactWhere, { assetNumber: exactNumber }] }, include: chairInclude })
      : null;
    const exactOutside = exact !== null && exact.lifecycle === 'retired' && Boolean(query.hideRetired);
    const total = (await this.prisma.wheelchair.count({ where })) + (exactOutside ? 1 : 0);
    const lastPage = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(Math.max(1, query.page ?? 1), lastPage);
    let rows: ChairRow[];
    if (exact) {
      const rest: Prisma.WheelchairWhereInput = { AND: [where, { id: { not: exact.id } }] };
      const skip = page === 1 ? 0 : (page - 1) * pageSize - 1;
      const take = page === 1 ? pageSize - 1 : pageSize;
      const others = await this.prisma.wheelchair.findMany({ where: rest, orderBy, skip, take, include: chairInclude });
      rows = page === 1 ? [exact, ...others] : others;
    } else {
      rows = await this.prisma.wheelchair.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize, include: chairInclude });
    }
    return { items: rows.map(toListItem), total, page, pageSize };
  }

  // ---------- Detail ----------

  private async findChair(db: Tx | PrismaService, id: string): Promise<ChairRow> {
    const chair = isUuid(id) ? await db.wheelchair.findUnique({ where: { id }, include: chairInclude }) : null;
    if (!chair) throw new NotFoundException(CHAIR_MESSAGES.notFound);
    return chair;
  }

  async detail(id: string): Promise<WheelchairDetail> {
    const chair = await this.findChair(this.prisma, id);
    const [accessories, assignments, events, repairs] = await Promise.all([
      this.prisma.accessoryType.findMany({ where: { id: { in: chair.accessories.map((a) => a.accessoryTypeId) } }, orderBy: { name: 'asc' } }),
      this.prisma.assignment.findMany({ where: { wheelchairId: id }, include: assignmentInclude, orderBy: { startedAt: 'desc' } }),
      this.prisma.locationEvent.findMany({ where: { wheelchairId: id }, include: eventInclude, orderBy: [{ at: 'desc' }, { createdAt: 'desc' }] }),
      this.prisma.repair.findMany({
        // A repair cancelled right after it was sent ("ביטול") never happened for the history.
        where: { wheelchairId: id, cancelledAt: null },
        include: {
          openedBy: { select: { fullName: true } },
          closedBy: { select: { fullName: true } },
        },
        orderBy: { openedAt: 'desc' },
      }),
    ]);
    const eventNames = await eventPatients(this.prisma, events);
    const active = assignments.find((a) => a.endedAt === null) ?? null;
    const location = chairLocation(chair);
    return {
      wheelchair: toWheelchair(chair),
      status: chairStatus(chair),
      model: { id: chair.model.id, name: chair.model.name, sortOrder: chair.model.sortOrder, active: chair.model.active },
      seatSize: { id: chair.seatSize.id, widthCm: chair.seatSize.widthCm, depthCm: chair.seatSize.depthCm, active: chair.seatSize.active },
      accessories: accessories.map((a) => ({ id: a.id, name: a.name, active: a.active })),
      location: location ? toLocation(location) : null,
      currentAssignment: active ? toAssignmentView(active) : null,
      assignmentHistory: assignments.map(toAssignmentView),
      locationHistory: events.map((e) => toEventView(e, eventNames)),
      repairs: repairs.map((r) => ({
        id: r.id,
        openedAt: r.openedAt.toISOString(),
        openedBy: r.openedBy?.fullName ?? SYSTEM_ACTOR,
        faultNote: r.faultNote,
        closedAt: r.closedAt?.toISOString() ?? null,
        closedBy: r.closedAt ? (r.closedBy?.fullName ?? SYSTEM_ACTOR) : null,
      })),
      qrToken: chair.qrToken,
    };
  }

  // ---------- QR (Phase 3) ----------

  /** Data for printing QR labels, in chair-code order. Unknown ids are skipped. */
  async qrLabels(ids: string[]): Promise<QrLabelChair[]> {
    const rows = await this.prisma.wheelchair.findMany({
      where: { id: { in: [...new Set(ids)].filter(isUuid) } },
      select: { id: true, assetNumber: true, qrToken: true },
      orderBy: { assetNumber: 'asc' },
    });
    return rows.map((r) => ({ id: r.id, assetCode: formatAssetCode(r.assetNumber), qrToken: r.qrToken }));
  }

  /** A scanned label → the chair id only (the page then loads the chair as the logged-in user). */
  async findByQrToken(token: string): Promise<QrLookupResult> {
    const chair = isQrToken(token) ? await this.prisma.wheelchair.findUnique({ where: { qrToken: token }, select: { id: true } }) : null;
    if (!chair) throw new NotFoundException(QR_NOT_FOUND_MESSAGE);
    return { id: chair.id };
  }

  /**
   * "החלפת ברקוד": a new random token; the old label stops working at once.
   * The tokens themselves are not written to the audit log.
   */
  async rotateQrToken(actorId: string, id: string): Promise<QrRotateResult> {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.findChair(tx, id);
      const qrToken = newQrToken();
      await tx.wheelchair.update({ where: { id }, data: { qrToken } });
      await writeAudit(tx, {
        actorId,
        action: 'wheelchair.qr_rotated',
        entityType: 'wheelchair',
        entityId: id,
        after: { assetCode: formatAssetCode(current.assetNumber) },
      });
      return { qrToken };
    });
  }

  // ---------- Create / update ----------

  /** Model, size, storage room and accessories must exist (and be usable). */
  private async assertReferences(tx: Tx, values: WheelchairFormValues, requireStorage: boolean) {
    // One query at a time (one connection inside a transaction), and only with valid ids:
    // a failed query would abort the whole transaction.
    const model = isUuid(values.modelId) ? await tx.wheelchairModel.findUnique({ where: { id: values.modelId } }) : null;
    if (!model) throw fieldError('modelId', CHAIR_MESSAGES.modelMissing);
    const size = isUuid(values.seatSizeId) ? await tx.seatSize.findUnique({ where: { id: values.seatSizeId } }) : null;
    if (!size) throw fieldError('seatSizeId', CHAIR_MESSAGES.sizeMissing);
    const storage =
      requireStorage && isUuid(values.storageLocationId ?? undefined)
        ? await tx.location.findUnique({ where: { id: values.storageLocationId! } })
        : null;
    if (requireStorage && (!storage || storage.type !== 'storage' || !storage.active)) {
      throw fieldError('storageLocationId', CHAIR_MESSAGES.storageMissing);
    }
  }

  /** The owner of a new private chair: a patient in the institution (or expected) without a chair. */
  private static async privateOwner(tx: Tx, patientId: string) {
    const patient = isUuid(patientId)
      ? await tx.patient.findUnique({ where: { id: patientId }, include: { department: { include: { location: true } }, assignments: { where: { endedAt: null } } } })
      : null;
    if (!patient || !patient.active || patient.assignments.length > 0 || !patient.department.location) {
      throw fieldError('ownerPatientId', PRIVATE_CHAIR_MESSAGES.ownerCannot);
    }
    return patient;
  }

  private static data(values: WheelchairFormValues) {
    return {
      modelId: values.modelId,
      seatSizeId: values.seatSizeId,
      condition: values.condition,
      manufacturer: values.manufacturer,
      serialNumber: values.serialNumber,
      acquisitionDate: values.acquisitionDate ? new Date(`${values.acquisitionDate}T00:00:00Z`) : null,
      footrestType: values.footrestType,
      armrestType: values.armrestType,
      notes: values.notes,
    };
  }

  /**
   * A new chair: of the institution → into a storage room; private (4R-e) → assigned to its
   * owner at once (a patient in the institution or expected, without a chair).
   */
  async create(actorId: string, raw: unknown): Promise<Wheelchair> {
    const values = new ZodValidationPipe(wheelchairFormSchema).transform(raw);
    // The waiting request this chair answers (optional, only when adding – not a field of the chair).
    const requestId = (raw as { requestId?: unknown } | null)?.requestId;
    const id = await this.prisma.$transaction(async (tx) => {
      const isPrivate = values.ownership === 'private';
      await this.assertReferences(tx, values, !isPrivate);
      const owner = isPrivate ? await WheelchairsService.privateOwner(tx, values.ownerPatientId!) : null;
      const at = new Date();
      const created = await tx.wheelchair.create({
        data: {
          ...WheelchairsService.data(values),
          storageLocationId: isPrivate ? null : values.storageLocationId,
          ownership: values.ownership,
          ownerPatientId: owner?.id ?? null,
        },
      });
      if (owner) {
        await tx.assignment.create({ data: { wheelchairId: created.id, patientId: owner.id, startedAt: at, assignedById: actorId } });
        await fillFitFromChair(tx, owner.id, created.id);
        await tx.patient.update({ where: { id: owner.id }, data: { waitingSince: null } });
        await tx.locationEvent.create({
          data: { wheelchairId: created.id, toLocationId: owner.department.location!.id, at, reason: MOVE_REASONS.privateReceived, actorId },
        });
      } else {
        await tx.locationEvent.create({
          data: { wheelchairId: created.id, toLocationId: values.storageLocationId!, at, reason: MOVE_REASONS.received, actorId },
        });
      }
      // Received already in repair: in repair ⇔ an open repair (Phase 4b).
      if (values.condition === 'in_repair') await openRepairRecord(tx, { wheelchairId: created.id, actorId, note: null, at });
      // A new chair that is ready (like "הוספת כיסאות"): the request chosen for it becomes "התקבל" +
      // "הכיסא שביקשת הגיע"; with none, whoever waits for such a chair hears "כיסא מתאים התפנה".
      if (!owner && values.condition === 'ready') {
        const chosen = typeof requestId === 'string' && requestId ? [requestId] : [];
        await receiveRequestsForNewChairs(tx, [{ id: created.id, modelId: created.modelId, seatSizeId: created.seatSizeId }], chosen, actorId, at);
      }
      await writeAudit(tx, {
        actorId,
        action: 'wheelchair.created',
        entityType: 'wheelchair',
        entityId: created.id,
        after: { assetCode: formatAssetCode(created.assetNumber), ...auditSnapshot(values) },
      });
      return created.id;
    });
    return toWheelchair(await this.findChair(this.prisma, id));
  }

  async update(actorId: string, id: string, raw: unknown): Promise<Wheelchair> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.findChair(tx, id);
      const assigned = current.assignments.length > 0;
      // Assigned: the location is the patient's department, never a storage room.
      const parsed = new ZodValidationPipe(assigned ? assignedWheelchairFormSchema : wheelchairFormSchema).transform(raw);
      // The condition is changed only by "שליחה לתיקון" / "חזר מתיקון" (repair records), never by the edit form.
      // Ownership (4R-e): "פרטי" only for a chair that is with its owner – the patient it is assigned to now.
      const holderId = current.assignments[0]?.patientId ?? null;
      if (parsed.ownership === 'private' && !holderId) throw fieldError('ownership', PRIVATE_CHAIR_MESSAGES.unassignedToPrivate);
      const values = {
        ...parsed,
        condition: current.condition,
        ownerPatientId: parsed.ownership === 'private' ? holderId : null,
      };
      await this.assertReferences(tx, values, !assigned);

      const before = auditSnapshot(toWheelchair(current));
      const after = auditSnapshot(values);
      const changed = AUDITED_FIELDS.filter((f) => JSON.stringify(before[f]) !== JSON.stringify(after[f]));

      await tx.wheelchair.update({
        where: { id },
        data: {
          ...WheelchairsService.data(values),
          storageLocationId: assigned ? null : values.storageLocationId,
          ownership: values.ownership,
          ownerPatientId: values.ownerPatientId,
        },
      });
      if (!assigned && current.storageLocationId && values.storageLocationId !== current.storageLocationId) {
        await tx.locationEvent.create({
          data: {
            wheelchairId: id,
            fromLocationId: current.storageLocationId,
            toLocationId: values.storageLocationId!,
            at: new Date(),
            reason: MOVE_REASONS.storageMove,
            actorId,
          },
        });
      }
      if (changed.length) {
        await writeAudit(tx, {
          actorId,
          action: 'wheelchair.updated',
          entityType: 'wheelchair',
          entityId: id,
          before: Object.fromEntries(changed.map((f) => [f, before[f]])) as Prisma.InputJsonObject,
          after: Object.fromEntries(changed.map((f) => [f, after[f]])) as Prisma.InputJsonObject,
        });
      }
    });
    return toWheelchair(await this.findChair(this.prisma, id));
  }

  /** "הוצאה משימוש": never deleted; keeps history. Only unassigned chairs. */
  async retire(actorId: string, id: string, reason: string): Promise<Wheelchair> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.findChair(tx, id);
      if (current.lifecycle === 'retired') throw new ConflictException(CHAIR_MESSAGES.alreadyRetired);
      if (current.assignments.length > 0) throw new ConflictException(RETIRE_ASSIGNED_MESSAGE);
      await tx.wheelchair.update({ where: { id }, data: { lifecycle: 'retired', retiredAt: new Date(), retirementReason: reason } });
      await writeAudit(tx, {
        actorId,
        action: 'wheelchair.retired',
        entityType: 'wheelchair',
        entityId: id,
        before: { lifecycle: 'active' },
        after: { lifecycle: 'retired', reason },
      });
    });
    return toWheelchair(await this.findChair(this.prisma, id));
  }

  // ---------- Dashboard ----------

  async dashboard(viewer: { userId: string; role: UserRole }): Promise<DashboardSummary> {
    // Chair requests: a physiotherapist counts only their own (as in the list).
    const requestWhere = { status: { in: ['open' as const, 'ordered' as const] }, ...(viewer.role === 'physiotherapist' ? { requestedById: viewer.userId } : {}) };
    const now = new Date();
    const windowStart = new Date(now.getTime() - REPAIR_AVERAGE_WINDOW_DAYS * DAY_MS);
    const [chairs, locations, events, models, openRequests, urgentRequests, closedRepairs, openRepairs, patientsHere, waiting, sizes] = await Promise.all([
      this.prisma.wheelchair.findMany({ include: chairInclude }),
      this.prisma.location.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.locationEvent.findMany({
        where: { fromLocationId: { not: null } },
        include: eventInclude,
        orderBy: [{ at: 'desc' }, { createdAt: 'desc' }],
        take: 6,
      }),
      this.prisma.wheelchairModel.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.chairRequest.count({ where: requestWhere }),
      this.prisma.chairRequest.count({ where: { ...requestWhere, urgency: { gte: URGENT_FROM } } }),
      this.prisma.repair.findMany({ where: { closedAt: { gte: windowStart }, cancelledAt: null }, select: { openedAt: true, closedAt: true } }),
      this.prisma.repair.findMany({
        where: { closedAt: null, wheelchair: { lifecycle: 'active', ownership: 'institution' } },
        select: { openedAt: true, wheelchairId: true, wheelchair: { select: { assetNumber: true } } },
        orderBy: { openedAt: 'asc' },
      }),
      this.prisma.patient.groupBy({ by: ['departmentId'], where: { presence: 'present' }, _count: { _all: true } }),
      this.prisma.patient.groupBy({ by: ['departmentId'], where: { active: true, waitingSince: { not: null }, assignments: { none: { endedAt: null } } }, _count: { _all: true } }),
      this.prisma.seatSize.findMany({ where: { active: true } }),
    ]);
    const eventNames = await eventPatients(this.prisma, events);
    const byStatus = Object.fromEntries(WHEELCHAIR_STATUSES.map((s) => [s, 0])) as Record<WheelchairStatus, number>;
    let inRepairAssigned = 0;
    let leftPatientChairs = 0;
    let privateChairs = 0;
    const perLocation = new Map<string, number>();
    const perLocationModel = new Map<string, Record<string, number>>();
    const freePerStorage = new Map<string, number>();
    const freeStock = new Map<string, { modelId: string; seatSizeId: string; count: number }>();
    for (const chair of chairs) {
      // Private chairs are not the institution's stock: counted on their own (4R-e).
      if (chair.ownership === 'private') {
        if (chair.lifecycle === 'active') privateChairs++;
        continue;
      }
      const status = chairStatus(chair);
      byStatus[status]++;
      if (status === 'in_repair' && chair.assignments.length > 0) inRepairAssigned++;
      if (chair.assignments[0] && !chair.assignments[0].patient.active) leftPatientChairs++;
      if (status === 'available') {
        if (chair.storageLocationId) freePerStorage.set(chair.storageLocationId, (freePerStorage.get(chair.storageLocationId) ?? 0) + 1);
        const key = `${chair.modelId}:${chair.seatSizeId}`;
        const cell = freeStock.get(key) ?? { modelId: chair.modelId, seatSizeId: chair.seatSizeId, count: 0 };
        cell.count++;
        freeStock.set(key, cell);
      }
      const location = chairLocation(chair);
      if (location) {
        perLocation.set(location.id, (perLocation.get(location.id) ?? 0) + 1);
        const byModel = perLocationModel.get(location.id) ?? {};
        byModel[chair.modelId] = (byModel[chair.modelId] ?? 0) + 1;
        perLocationModel.set(location.id, byModel);
      }
    }
    const countsFor = (type: 'department' | 'storage') =>
      locations
        .filter((l) => l.type === type)
        .map((l) => ({
          locationId: l.id,
          name: l.name,
          color: l.color,
          chairs: perLocation.get(l.id) ?? 0,
          byModel: perLocationModel.get(l.id) ?? {},
          ...(type === 'department'
            ? { patients: patientsHere.find((p) => p.departmentId === l.departmentId)?._count._all ?? 0 }
            : { available: freePerStorage.get(l.id) ?? 0 }),
        }));
    const days = (from: Date, to: Date) => (to.getTime() - from.getTime()) / DAY_MS;
    const overdue = openRepairs.filter((r) => days(r.openedAt, now) > REPAIR_OVERDUE_DAYS);
    const oldest = overdue[0];
    const departmentLocation = (departmentId: string) => locations.find((l) => l.departmentId === departmentId);
    return {
      totalOperational: OPERATIONAL_STATUSES.reduce((sum, s) => sum + byStatus[s], 0),
      byStatus,
      inRepairAssigned,
      leftPatientChairs,
      models: models.map((m) => ({ id: m.id, name: m.name })),
      byDepartment: countsFor('department'),
      byStorage: countsFor('storage'),
      recentMoves: events.map((e) => toEventView(e, eventNames)),
      openRequests,
      urgentRequests,
      privateChairs,
      repairs: {
        averageDays: closedRepairs.length ? Math.round((closedRepairs.reduce((sum, r) => sum + days(r.openedAt, r.closedAt!), 0) / closedRepairs.length) * 10) / 10 : null,
        overdue: overdue.length,
        oldest: oldest ? { wheelchairId: oldest.wheelchairId, assetCode: formatAssetCode(oldest.wheelchair.assetNumber), days: Math.floor(days(oldest.openedAt, now)) } : null,
      },
      waitingByDepartment: waiting
        .map((w) => ({ w, location: departmentLocation(w.departmentId) }))
        .filter((x) => x.location)
        .map(({ w, location }) => ({ departmentId: w.departmentId, locationId: location!.id, name: location!.name, color: location!.color, count: w._count._all })),
      seatSizes: [...sizes].sort(compareSeatSizes).map((z) => ({ id: z.id, label: formatSeatSize(z) })),
      freeStock: [...freeStock.values()],
    };
  }
}

/** The audited fields of a chair, in one comparable shape. */
function auditSnapshot(v: Pick<Wheelchair, (typeof AUDITED_FIELDS)[number]>): Record<(typeof AUDITED_FIELDS)[number], Prisma.InputJsonValue | null> {
  return {
    modelId: v.modelId,
    seatSizeId: v.seatSizeId,
    condition: v.condition,
    storageLocationId: v.storageLocationId,
    manufacturer: v.manufacturer,
    serialNumber: v.serialNumber,
    acquisitionDate: v.acquisitionDate,
    footrestType: v.footrestType,
    armrestType: v.armrestType,
    notes: v.notes,
    ownership: v.ownership,
    ownerPatientId: v.ownerPatientId,
  };
}

