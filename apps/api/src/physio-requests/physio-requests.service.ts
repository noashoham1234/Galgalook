import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  formatPatientName,
  PERMISSIONS,
  PHYSIO_REQUEST_MESSAGES,
  type PhysioRequestQuery,
  type PhysioRequestStats,
  type PhysioRequestView,
  type ReportPeriod,
} from '@galgalook/shared';
import type { z } from 'zod';
import type { changePhysioRequestSchema, createPhysioRequestSchema } from '@galgalook/shared';
import type { AuthContext } from '../auth/decorators.ts';
import { writeAudit } from '../audit/write-audit.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { physioRequestStats } from './physio-request-stats.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const include = {
  patient: { include: { department: true } },
  createdBy: { select: { id: true, fullName: true } },
  takenBy: { select: { fullName: true } },
  doneBy: { select: { fullName: true } },
} satisfies Prisma.PhysioRequestInclude;

type Row = Prisma.PhysioRequestGetPayload<{ include: typeof include }>;

function toView(r: Row): PhysioRequestView {
  return {
    id: r.id,
    number: r.requestNumber,
    patient: {
      id: r.patient.id,
      displayName: formatPatientName(r.patient),
      departmentId: r.patient.departmentId,
      departmentName: r.patient.department.name,
      presence: r.patient.presence,
    },
    source: r.source,
    content: r.content,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    createdBy: r.createdBy,
    takenAt: r.takenAt?.toISOString() ?? null,
    takenBy: r.takenBy?.fullName ?? null,
    doneAt: r.doneAt?.toISOString() ?? null,
    doneBy: r.doneBy?.fullName ?? null,
    doneNote: r.doneNote,
  };
}

/**
 * "פניות לפיזיותרפיה" (2026-12-14). Management sends; the physio manager and the physiotherapists
 * who starred the patient's department get a bell notice and move the steps; the sender is told of
 * every step. A physiotherapist sees only the departments they starred (none starred = none);
 * the physio manager and management see everything. Audited without the text (it may name people).
 */
@Injectable()
export class PhysioRequestsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** What this user may see: a physiotherapist – the patients of the departments they starred (now). */
  private async visibleTo(auth: AuthContext): Promise<Prisma.PhysioRequestWhereInput> {
    if (auth.role !== 'physiotherapist') return {};
    const starred = await this.prisma.userDepartment.findMany({ where: { userId: auth.userId }, select: { departmentId: true } });
    return { patient: { departmentId: { in: starred.map((s) => s.departmentId) } } };
  }

  async list(auth: AuthContext, query: PhysioRequestQuery): Promise<PhysioRequestView[]> {
    if (query.patientId && !UUID.test(query.patientId)) return [];
    const where: Prisma.PhysioRequestWhereInput = {
      ...(await this.visibleTo(auth)),
      ...(query.tab === 'open' ? { status: { in: ['requested', 'in_progress'] } } : query.tab === 'done' ? { status: 'done' } : {}),
      ...(query.mine ? { createdById: auth.userId } : {}),
      ...(query.patientId ? { patientId: query.patientId } : {}),
    };
    const rows = await this.prisma.physioRequest.findMany({
      where,
      include,
      // Open: the oldest first (they wait longest); handled: the newest first.
      orderBy: query.tab === 'done' ? { doneAt: 'desc' } : query.tab === 'open' ? { createdAt: 'asc' } : { createdAt: 'desc' },
      take: 500,
    });
    return rows.map(toView);
  }

  async one(auth: AuthContext, id: string): Promise<PhysioRequestView> {
    if (!UUID.test(id)) throw new NotFoundException(PHYSIO_REQUEST_MESSAGES.notFound);
    const row = await this.prisma.physioRequest.findFirst({ where: { id, ...(await this.visibleTo(auth)) }, include });
    if (!row) throw new NotFoundException(PHYSIO_REQUEST_MESSAGES.notFound);
    return toView(row);
  }

  async create(auth: AuthContext, body: z.output<typeof createPhysioRequestSchema>): Promise<PhysioRequestView> {
    const patient = await this.prisma.patient.findUnique({ where: { id: body.patientId } });
    if (!patient) throw new NotFoundException(PHYSIO_REQUEST_MESSAGES.patientNotFound);
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.physioRequest.create({
        data: { patientId: patient.id, source: body.source, content: body.content, createdById: auth.userId },
        include,
      });
      // To: every active physio manager + the active physiotherapists who starred the department (2026-12-14).
      const recipients = await tx.user.findMany({
        where: {
          active: true,
          deletedAt: null,
          id: { not: auth.userId },
          OR: [
            { role: { in: PERMISSIONS['physioRequests.handle'].filter((r) => r !== 'physiotherapist') } },
            { role: 'physiotherapist', departments: { some: { departmentId: patient.departmentId } } },
          ],
        },
        select: { id: true },
      });
      if (recipients.length) {
        await tx.notification.createMany({
          data: recipients.map((u) => ({ userId: u.id, kind: 'physio_request_new', physioRequestId: row.id, subjectUserId: auth.userId })),
        });
      }
      await writeAudit(tx, {
        actorId: auth.userId,
        action: 'physio_request.created',
        entityType: 'physio_request',
        entityId: row.id,
        after: { number: row.requestNumber, patientId: patient.id, source: body.source, recipients: recipients.length },
      });
      return row;
    });
    return toView(created);
  }

  /** "קיבלתי – בטיפול" / "טופל" (+ note). "טופל" straight from "בקשה" records "בטיפול" at the same moment. */
  async change(auth: AuthContext, id: string, body: z.output<typeof changePhysioRequestSchema>): Promise<PhysioRequestView> {
    if (!UUID.test(id)) throw new NotFoundException(PHYSIO_REQUEST_MESSAGES.notFound);
    const visible = await this.visibleTo(auth);
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM physio_requests WHERE id = ${id}::uuid FOR UPDATE`;
      const current = await tx.physioRequest.findFirst({ where: { id, ...visible } });
      if (!current) throw new NotFoundException(PHYSIO_REQUEST_MESSAGES.notFound);
      if (current.status === 'done') throw new ConflictException(PHYSIO_REQUEST_MESSAGES.alreadyDone);
      if (body.status === 'in_progress' && current.status === 'in_progress') throw new ConflictException(PHYSIO_REQUEST_MESSAGES.alreadyInProgress);
      const now = new Date();
      const taken = current.takenAt ? {} : { takenAt: now, takenById: auth.userId };
      const row = await tx.physioRequest.update({
        where: { id },
        data: body.status === 'in_progress' ? { status: 'in_progress', ...taken } : { status: 'done', ...taken, doneAt: now, doneById: auth.userId, doneNote: body.note },
        include,
      });
      // The sender hears of every step (with the note at "טופל").
      if (row.createdById !== auth.userId) {
        await tx.notification.create({
          data: { userId: row.createdById, kind: 'physio_request_status', physioRequestId: row.id, physioRequestStatus: row.status, subjectUserId: auth.userId },
        });
      }
      await writeAudit(tx, {
        actorId: auth.userId,
        action: 'physio_request.status_changed',
        entityType: 'physio_request',
        entityId: row.id,
        before: { status: current.status },
        after: { status: row.status, note: body.status === 'done' && body.note !== null },
      });
      return row;
    });
    return toView(updated);
  }

  stats(year: number, period: ReportPeriod, departmentId?: string): Promise<PhysioRequestStats> {
    return physioRequestStats(this.prisma, year, period, departmentId && UUID.test(departmentId) ? departmentId : undefined);
  }
}
