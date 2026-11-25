import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PlacesOverview } from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';

type Tx = Prisma.TransactionClient;

export const PLACE_MESSAGES = {
  notFound: 'המקום לא נמצא.',
  nameTaken: 'כבר קיים מקום בשם הזה (מחלקה או מחסן).',
  departmentInUse: 'אי אפשר להשבית מחלקה שיש בה מטופלים פעילים. יש להעביר אותם קודם למחלקה אחרת.',
  storageInUse: 'אי אפשר להשבית מחסן שיש בו כיסאות. יש להעביר אותם קודם למחסן אחר.',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nameConflict = () =>
  new ConflictException({ statusCode: 409, message: PLACE_MESSAGES.nameTaken, errors: [{ path: 'name', message: PLACE_MESSAGES.nameTaken }] });

/** Departments (each also a location, same name) and storage rooms. Never deleted. */
@Injectable()
export class PlacesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Names are unique across departments and storage rooms (all are locations). */
  private async assertNameFree(tx: Tx, name: string, except?: { departmentId?: string; locationId?: string }) {
    const [location, department] = [
      await tx.location.findUnique({ where: { name } }),
      await tx.department.findUnique({ where: { name } }),
    ];
    if (location && location.id !== except?.locationId) throw nameConflict();
    if (department && department.id !== except?.departmentId) throw nameConflict();
  }

  /** Every change of places runs one at a time (unique names, usage checks). */
  private serialized<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:places'))`;
      return work(tx);
    });
  }

  async overview(): Promise<PlacesOverview> {
    const [departments, storageRooms, activeAssignments, storedChairs] = await Promise.all([
      this.prisma.department.findMany({
        include: { location: true, _count: { select: { patients: { where: { active: true } } } } },
        orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }],
      }),
      this.prisma.location.findMany({ where: { type: 'storage' }, orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }] }),
      this.prisma.assignment.findMany({
        where: { endedAt: null, wheelchair: { lifecycle: 'active' } },
        select: { patient: { select: { departmentId: true } } },
      }),
      this.prisma.wheelchair.groupBy({
        by: ['storageLocationId'],
        where: { lifecycle: 'active', storageLocationId: { not: null }, assignments: { none: { endedAt: null } } },
        _count: { _all: true },
      }),
    ]);
    const chairsPerDepartment = new Map<string, number>();
    for (const a of activeAssignments) {
      chairsPerDepartment.set(a.patient.departmentId, (chairsPerDepartment.get(a.patient.departmentId) ?? 0) + 1);
    }
    const chairsPerStorage = new Map(storedChairs.map((g) => [g.storageLocationId!, g._count._all]));
    return {
      departments: departments.map((d) => ({
        id: d.id,
        name: d.name,
        active: d.active,
        locationId: d.location!.id,
        activePatients: d._count.patients,
        chairs: chairsPerDepartment.get(d.id) ?? 0,
      })),
      storageRooms: storageRooms.map((l) => ({ id: l.id, name: l.name, active: l.active, chairs: chairsPerStorage.get(l.id) ?? 0 })),
    };
  }

  async createDepartment(actorId: string, name: string) {
    await this.serialized(async (tx) => {
      await this.assertNameFree(tx, name);
      const last = await tx.department.aggregate({ _max: { sortOrder: true } });
      const sortOrder = (last._max.sortOrder ?? 0) + 1;
      const department = await tx.department.create({ data: { name, sortOrder } });
      await tx.location.create({ data: { name, type: 'department', departmentId: department.id, sortOrder } });
      await writeAudit(tx, { actorId, action: 'place.created', entityType: 'department', entityId: department.id, after: { name } });
    });
    return this.overview();
  }

  async createStorage(actorId: string, name: string) {
    await this.serialized(async (tx) => {
      await this.assertNameFree(tx, name);
      const last = await tx.location.aggregate({ where: { type: 'storage' }, _max: { sortOrder: true } });
      const location = await tx.location.create({ data: { name, type: 'storage', sortOrder: (last._max.sortOrder ?? 100) + 1 } });
      await writeAudit(tx, { actorId, action: 'place.created', entityType: 'storage', entityId: location.id, after: { name } });
    });
    return this.overview();
  }

  /** Rename keeps the department and its location in sync. Deactivation only when not in use. */
  async updateDepartment(actorId: string, id: string, input: { name?: string; active?: boolean }) {
    await this.serialized(async (tx) => {
      const department = UUID.test(id) ? await tx.department.findUnique({ where: { id }, include: { location: true } }) : null;
      if (!department || !department.location) throw new NotFoundException(PLACE_MESSAGES.notFound);
      if (input.name !== undefined && input.name !== department.name) {
        await this.assertNameFree(tx, input.name, { departmentId: id, locationId: department.location.id });
      }
      if (input.active === false && department.active) {
        const patients = await tx.patient.count({ where: { departmentId: id, active: true } });
        if (patients > 0) throw new ConflictException(PLACE_MESSAGES.departmentInUse);
      }
      const data = { ...(input.name !== undefined ? { name: input.name } : {}), ...(input.active !== undefined ? { active: input.active } : {}) };
      await tx.department.update({ where: { id }, data });
      await tx.location.update({ where: { id: department.location.id }, data });
      await writeAudit(tx, {
        actorId,
        action: 'place.updated',
        entityType: 'department',
        entityId: id,
        before: { name: department.name, active: department.active },
        after: { name: input.name ?? department.name, active: input.active ?? department.active },
      });
    });
    return this.overview();
  }

  async updateStorage(actorId: string, id: string, input: { name?: string; active?: boolean }) {
    await this.serialized(async (tx) => {
      const location = UUID.test(id) ? await tx.location.findUnique({ where: { id } }) : null;
      if (!location || location.type !== 'storage') throw new NotFoundException(PLACE_MESSAGES.notFound);
      if (input.name !== undefined && input.name !== location.name) await this.assertNameFree(tx, input.name, { locationId: id });
      if (input.active === false && location.active) {
        const chairs = await tx.wheelchair.count({
          where: { storageLocationId: id, lifecycle: 'active', assignments: { none: { endedAt: null } } },
        });
        if (chairs > 0) throw new ConflictException(PLACE_MESSAGES.storageInUse);
      }
      await tx.location.update({
        where: { id },
        data: { ...(input.name !== undefined ? { name: input.name } : {}), ...(input.active !== undefined ? { active: input.active } : {}) },
      });
      await writeAudit(tx, {
        actorId,
        action: 'place.updated',
        entityType: 'storage',
        entityId: id,
        before: { name: location.name, active: location.active },
        after: { name: input.name ?? location.name, active: input.active ?? location.active },
      });
    });
    return this.overview();
  }
}
