import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ACTIVE_REQUEST_STATUSES,
  can,
  canChangeRequestStatus,
  FORBIDDEN_MESSAGE,
  formatPatientName,
  formatSeatSize,
  REQUEST_MESSAGES,
  type ChairRequestQuery,
  type ChairRequestStatus,
  type ChairRequestView,
  type PatientActiveRequest,
} from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import type { AuthContext } from '../auth/decorators.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { notifyRequestStatus } from '../notifications/notify.ts';
import { activeOrderForLink } from '../orders/order-records.ts';
import { linkNewRequest, syncOrderRequests } from '../orders/request-links.ts';
import { PATIENT_MESSAGES } from '../patients/patients.service.ts';
import { PrismaService } from '../prisma/prisma.service.ts';

type Tx = Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string | undefined | null): v is string => !!v && UUID.test(v);
const fieldError = (path: string, message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ path, message }] });

/** One "כיסא מתאים התפנה" notification sent for the request = it was answered. */
const matchingNotice = { where: { kind: 'matching_chair' }, select: { id: true }, take: 1 } satisfies Prisma.ChairRequest$notificationsArgs;

const requestInclude = {
  patient: { include: { department: true } },
  model: { select: { name: true } },
  seatSize: true,
  requestedBy: { select: { id: true, fullName: true } },
  statusChangedBy: { select: { fullName: true } },
  notifications: matchingNotice,
  order: { select: { id: true, orderNumber: true, supplier: { select: { name: true } } } },
} satisfies Prisma.ChairRequestInclude;
type RequestRow = Prisma.ChairRequestGetPayload<{ include: typeof requestInclude }>;

/**
 * Answered = the manager changed its status (הוזמן / התקבל / בוטלה), or a "כיסא מתאים התפנה"
 * notification was sent for it. Until then the patient shows "נשלחה בקשה לכיסא".
 */
const isAnswered = (r: { status: ChairRequestStatus; notifications: Array<{ id: string }> }) => r.status !== 'open' || r.notifications.length > 0;

/** What the patients list, the patient page and the chair picker show of an active request. */
export const activeRequestInclude = {
  model: { select: { name: true } },
  seatSize: true,
  requestedBy: { select: { id: true, fullName: true } },
  notifications: matchingNotice,
} satisfies Prisma.ChairRequestInclude;
type ActiveRequestRow = Prisma.ChairRequestGetPayload<{ include: typeof activeRequestInclude }>;
export const activeRequestWhere = { status: { in: [...ACTIVE_REQUEST_STATUSES] } } satisfies Prisma.ChairRequestWhereInput;

export function activeRequestView(r: ActiveRequestRow): PatientActiveRequest {
  return {
    id: r.id,
    modelId: r.modelId,
    modelName: r.model.name,
    seatSizeId: r.seatSizeId,
    seatSizeLabel: formatSeatSize(r.seatSize),
    urgency: r.urgency,
    status: r.status === 'ordered' ? 'ordered' : 'open',
    answered: isAnswered(r),
    note: r.note,
    requestedBy: r.requestedBy,
    createdAt: r.createdAt.toISOString(),
  };
}

/** Who sees which requests: a physiotherapist only their own; everyone else (manager, management) all. */
const visibleTo = (auth: AuthContext): Prisma.ChairRequestWhereInput => (auth.role === 'physiotherapist' ? { requestedById: auth.userId } : {});

/**
 * Marks the patient's active request "התקבל" while assigning a chair to them
 * (the dialog asks "לסמן את הבקשה כ'התקבל'?"). Used by the assignments service
 * inside its transaction; ignores a request that is not active or not this patient's.
 */
export async function receiveRequestOnAssign(tx: Tx, requestId: string | null, patientId: string, actorId: string) {
  if (!isUuid(requestId)) return;
  const request = await tx.chairRequest.findUnique({ where: { id: requestId } });
  if (!request || request.patientId !== patientId || !(ACTIVE_REQUEST_STATUSES as readonly string[]).includes(request.status)) return;
  await tx.chairRequest.update({ where: { id: request.id }, data: { status: 'received', statusChangedAt: new Date(), statusChangedById: actorId } });
  await notifyRequestStatus(tx, request, 'received', actorId);
  await writeAudit(tx, { actorId, action: 'chair_request.status_changed', entityType: 'chair_request', entityId: request.id, before: { status: request.status }, after: { status: 'received', via: 'assignment' } });
}

@Injectable()
export class ChairRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  private async view(rows: RequestRow[]): Promise<ChairRequestView[]> {
    // Available chairs of exactly each requested model + size (one query for all).
    const counts = await this.prisma.wheelchair.groupBy({
      by: ['modelId', 'seatSizeId'],
      where: { lifecycle: 'active', condition: 'ready', assignments: { none: { endedAt: null } } },
      _count: { _all: true },
    });
    const available = new Map(counts.map((c) => [`${c.modelId}|${c.seatSizeId}`, c._count._all]));
    return rows.map((r) => ({
      id: r.id,
      patient: { id: r.patient.id, displayName: formatPatientName(r.patient), departmentName: r.patient.department.name, active: r.patient.active },
      modelId: r.modelId,
      modelName: r.model.name,
      seatSizeId: r.seatSizeId,
      seatSizeLabel: formatSeatSize(r.seatSize),
      urgency: r.urgency,
      note: r.note,
      status: r.status,
      answered: isAnswered(r),
      requestedBy: r.requestedBy,
      createdAt: r.createdAt.toISOString(),
      statusChangedAt: r.statusChangedAt?.toISOString() ?? null,
      orderedAt: r.orderedAt?.toISOString() ?? null,
      statusChangedBy: r.statusChangedBy?.fullName ?? null,
      order: r.order ? { id: r.order.id, orderNumber: r.order.orderNumber, supplierName: r.order.supplier.name } : null,
      matchingAvailable: (ACTIVE_REQUEST_STATUSES as readonly string[]).includes(r.status) ? (available.get(`${r.modelId}|${r.seatSizeId}`) ?? 0) : 0,
    }));
  }

  /** Most urgent first, then the oldest (the manager's order; grouping by model + size is done on the screen). */
  async list(auth: AuthContext, query: ChairRequestQuery): Promise<ChairRequestView[]> {
    const departments = (query.departmentIds ?? []).filter(isUuid);
    const where: Prisma.ChairRequestWhereInput = {
      ...visibleTo(auth),
      ...(query.status === 'all' ? {} : { status: { in: [...ACTIVE_REQUEST_STATUSES] } }),
      ...(query.patientId ? { patientId: isUuid(query.patientId) ? query.patientId : '00000000-0000-0000-0000-000000000000' } : {}),
      ...(query.departmentIds?.length ? { patient: { departmentId: { in: departments } } } : {}),
    };
    const rows = await this.prisma.chairRequest.findMany({
      where,
      include: requestInclude,
      orderBy: [{ urgency: 'desc' }, { createdAt: 'asc' }],
    });
    return this.view(rows);
  }

  /** For the chair picker: the patient's active request, whoever created it. */
  async activeForPatient(patientId: string): Promise<PatientActiveRequest | null> {
    if (!isUuid(patientId)) throw new NotFoundException(PATIENT_MESSAGES.notFound);
    const r = await this.prisma.chairRequest.findFirst({ where: { patientId, ...activeRequestWhere }, include: activeRequestInclude });
    return r ? activeRequestView(r) : null;
  }

  async create(
    auth: AuthContext,
    input: { patientId: string; modelId: string; seatSizeId: string; urgency: number; note: string | null },
  ): Promise<ChairRequestView> {
    const id = await this.prisma.$transaction(async (tx) => {
      const patient = isUuid(input.patientId) ? await tx.patient.findUnique({ where: { id: input.patientId } }) : null;
      if (!patient) throw new NotFoundException(PATIENT_MESSAGES.notFound);
      if (!patient.active) throw new ConflictException(REQUEST_MESSAGES.patientLeft);
      const model = isUuid(input.modelId) ? await tx.wheelchairModel.findUnique({ where: { id: input.modelId } }) : null;
      if (!model || !model.active) throw fieldError('modelId', REQUEST_MESSAGES.modelMissing);
      const size = isUuid(input.seatSizeId) ? await tx.seatSize.findUnique({ where: { id: input.seatSizeId } }) : null;
      if (!size || !size.active) throw fieldError('seatSizeId', REQUEST_MESSAGES.sizeMissing);
      await tx.$queryRaw`SELECT id FROM patients WHERE id = ${patient.id}::uuid FOR UPDATE`;
      const active = await tx.chairRequest.count({ where: { patientId: patient.id, status: { in: [...ACTIVE_REQUEST_STATUSES] } } });
      if (active > 0) throw new ConflictException(REQUEST_MESSAGES.alreadyActive);
      const created = await tx.chairRequest.create({
        data: { patientId: patient.id, modelId: model.id, seatSizeId: size.id, urgency: input.urgency, note: input.note, requestedById: auth.userId },
      });
      await writeAudit(tx, {
        actorId: auth.userId,
        action: 'chair_request.created',
        entityType: 'chair_request',
        entityId: created.id,
        after: { patientId: patient.id, model: model.name, seatSize: formatSeatSize(size), urgency: input.urgency, note: input.note },
      });
      // An active order of this model + size with room: the request is marked "הוזמן" with it at once (2026-12-06).
      await linkNewRequest(tx, created.id, auth.userId);
      return created.id;
    });
    const row = await this.prisma.chairRequest.findUniqueOrThrow({ where: { id }, include: requestInclude });
    return (await this.view([row]))[0]!;
  }

  /**
   * "הוזמן" / "התקבל": requests.manage (physio manager, management). "בוטלה": the
   * requester (own request, with requests.create) or requests.manage. Allowed transitions only; the requester gets a bell
   * notification when someone else changed it.
   */
  async changeStatus(auth: AuthContext, id: string, status: Exclude<ChairRequestStatus, 'open'>, orderId: string | null = null): Promise<ChairRequestView> {
    await this.prisma.$transaction(async (tx) => {
      const request = isUuid(id) ? await tx.chairRequest.findUnique({ where: { id } }) : null;
      // A physiotherapist does not even see other people's requests.
      if (!request || (auth.role === 'physiotherapist' && request.requestedById !== auth.userId)) throw new NotFoundException(REQUEST_MESSAGES.notFound);
      const manager = can(auth.role, 'requests.manage');
      const allowed = manager || (status === 'cancelled' && request.requestedById === auth.userId && can(auth.role, 'requests.create'));
      if (!allowed) throw new ForbiddenException(FORBIDDEN_MESSAGE);
      await tx.$queryRaw`SELECT id FROM chair_requests WHERE id = ${request.id}::uuid FOR UPDATE`;
      const current = await tx.chairRequest.findUniqueOrThrow({ where: { id: request.id } });
      if (!canChangeRequestStatus(current.status, status)) throw new ConflictException(REQUEST_MESSAGES.badTransition);
      // "הוזמן" may name its order (Phase 5a): it must exist and still wait for chairs.
      const order = status === 'ordered' && orderId ? await activeOrderForLink(tx, orderId) : null;
      const at = new Date();
      await tx.chairRequest.update({
        where: { id: current.id },
        data: { status, statusChangedAt: at, statusChangedById: auth.userId, ...(status === 'ordered' ? { orderedAt: at, orderId: order?.id ?? null } : {}) },
      });
      await notifyRequestStatus(tx, current, status, auth.userId);
      await writeAudit(tx, {
        actorId: auth.userId,
        action: 'chair_request.status_changed',
        entityType: 'chair_request',
        entityId: current.id,
        before: { status: current.status },
        after: order ? { status, orderId: order.id, orderNumber: order.orderNumber } : { status },
      });
      // A cancelled request of an order frees its place for the next open request (2026-12-06).
      if (status === 'cancelled' && current.orderId && current.status === 'ordered') await syncOrderRequests(tx, current.orderId, auth.userId);
    });
    const row = await this.prisma.chairRequest.findUniqueOrThrow({ where: { id }, include: requestInclude });
    return (await this.view([row]))[0]!;
  }
}
