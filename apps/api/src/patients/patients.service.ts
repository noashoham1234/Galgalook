import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  formatAssetCode,
  formatPatientName,
  PATIENT_MOVE_REASON,
  patientFormSchema,
  type PatientDetail,
  type PatientFormValues,
  type PatientListItem,
  type PatientQuery,
} from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';

type Tx = Prisma.TransactionClient;

export const PATIENT_MESSAGES = {
  notFound: 'המטופל/ת לא נמצא/ה.',
  internalIdTaken: 'המזהה הפנימי כבר קיים אצל מטופל/ת אחר/ת.',
  departmentMissing: 'יש לבחור מחלקה פעילה מהרשימה.',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string | undefined): v is string => !!v && UUID.test(v);
const fieldError = (status: 400 | 409, path: string, message: string) => {
  const body = { statusCode: status, message, errors: [{ path, message }] };
  return status === 400 ? new BadRequestException(body) : new ConflictException(body);
};

const patientInclude = {
  department: true,
  assignments: { where: { endedAt: null }, include: { wheelchair: { select: { id: true, assetNumber: true } } } },
} satisfies Prisma.PatientInclude;
type PatientRow = Prisma.PatientGetPayload<{ include: typeof patientInclude }>;

function toListItem(p: PatientRow): PatientListItem {
  const chair = p.assignments[0]?.wheelchair;
  return {
    id: p.id,
    internalId: p.internalId,
    firstName: p.firstName,
    lastName: p.lastName,
    displayName: formatPatientName(p),
    departmentId: p.departmentId,
    departmentName: p.department.name,
    active: p.active,
    currentChair: chair ? { id: chair.id, assetCode: formatAssetCode(chair.assetNumber) } : null,
  };
}

/** Each typed word must match the first name, last name or internal ID ("כהן דנה" finds Dana Cohen). */
export function patientSearchWhere(q: string): Prisma.PatientWhereInput {
  const words = q.trim().split(/\s+/).filter(Boolean);
  return {
    AND: words.map((w) => ({
      OR: [
        { firstName: { contains: w, mode: 'insensitive' as const } },
        { lastName: { contains: w, mode: 'insensitive' as const } },
        { internalId: { contains: w, mode: 'insensitive' as const } },
      ],
    })),
  };
}

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PatientQuery): Promise<PatientListItem[]> {
    const status = query.status ?? 'active';
    const rows = await this.prisma.patient.findMany({
      where: {
        ...(query.q?.trim() ? patientSearchWhere(query.q) : {}),
        ...(query.departmentId ? { departmentId: isUuid(query.departmentId) ? query.departmentId : '00000000-0000-0000-0000-000000000000' } : {}),
        ...(status === 'all' ? {} : { active: status === 'active' }),
      },
      include: patientInclude,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    return rows.map(toListItem);
  }

  private async findOrThrow(db: Tx | PrismaService, id: string): Promise<PatientRow> {
    const row = isUuid(id) ? await db.patient.findUnique({ where: { id }, include: patientInclude }) : null;
    if (!row) throw new NotFoundException(PATIENT_MESSAGES.notFound);
    return row;
  }

  async detail(id: string): Promise<PatientDetail> {
    const row = await this.findOrThrow(this.prisma, id);
    const assignments = await this.prisma.assignment.findMany({
      where: { patientId: id },
      include: { wheelchair: { select: { id: true, assetNumber: true } } },
      orderBy: { startedAt: 'desc' },
    });
    return {
      ...toListItem(row),
      assignments: assignments.map((a) => ({
        id: a.id,
        wheelchairId: a.wheelchair.id,
        assetCode: formatAssetCode(a.wheelchair.assetNumber),
        startedAt: a.startedAt.toISOString(),
        endedAt: a.endedAt?.toISOString() ?? null,
      })),
    };
  }

  private async assertDepartment(tx: Tx, departmentId: string) {
    const department = isUuid(departmentId) ? await tx.department.findUnique({ where: { id: departmentId }, include: { location: true } }) : null;
    if (!department || !department.active || !department.location) {
      throw fieldError(400, 'departmentId', PATIENT_MESSAGES.departmentMissing);
    }
    return department;
  }

  private async assertInternalIdFree(tx: Tx, internalId: string, exceptId?: string) {
    const other = await tx.patient.findUnique({ where: { internalId } });
    if (other && other.id !== exceptId) throw fieldError(409, 'internalId', PATIENT_MESSAGES.internalIdTaken);
  }

  async create(actorId: string, raw: unknown): Promise<PatientListItem> {
    const values = new ZodValidationPipe(patientFormSchema).transform(raw);
    const id = await this.prisma.$transaction(async (tx) => {
      await this.assertDepartment(tx, values.departmentId);
      await this.assertInternalIdFree(tx, values.internalId);
      const created = await tx.patient.create({ data: values });
      await writeAudit(tx, { actorId, action: 'patient.created', entityType: 'patient', entityId: created.id, after: snapshot(values) });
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
      await this.assertInternalIdFree(tx, values.internalId, id);
      const moved = values.departmentId !== current.departmentId;
      const target = moved ? await this.assertDepartment(tx, values.departmentId) : null;

      const before = snapshot(current);
      const after = snapshot(values);
      const changed = (Object.keys(after) as Array<keyof typeof after>).filter((k) => before[k] !== after[k]);
      if (changed.length === 0) return;

      await tx.patient.update({ where: { id }, data: values });
      await writeAudit(tx, {
        actorId,
        action: 'patient.updated',
        entityType: 'patient',
        entityId: id,
        before: Object.fromEntries(changed.map((k) => [k, before[k]])),
        after: Object.fromEntries(changed.map((k) => [k, after[k]])),
      });

      const chair = current.assignments[0]?.wheelchair;
      if (moved && chair) {
        const fromLocation = await tx.location.findUnique({ where: { departmentId: current.departmentId } });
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

function snapshot(v: Pick<PatientFormValues, 'internalId' | 'firstName' | 'lastName' | 'departmentId' | 'active'>) {
  return { internalId: v.internalId, firstName: v.firstName, lastName: v.lastName, departmentId: v.departmentId, active: v.active };
}
