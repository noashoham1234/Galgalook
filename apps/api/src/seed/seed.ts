import {
  formatAssetCode,
  INITIAL_ACCESSORIES,
  INITIAL_DEPARTMENTS,
  INITIAL_PLACE_COLORS,
  INITIAL_MODELS,
  INITIAL_SEAT_SIZES,
  INITIAL_STORAGE_ROOMS,
} from '@galgalook/shared';
import { createDemoData } from '@galgalook/shared/demo';
import type { PrismaClient } from '../generated/prisma/client.ts';

/**
 * Database seed. Two independent parts:
 *
 * 1. `seedCatalogs` – the institution's REAL starting catalogs (10 departments,
 *    each also a location; 3 storage rooms; 7 models; 6 seat sizes). Runs in
 *    every environment. Only creates what is missing; never changes or deletes
 *    existing rows, so edits made later in the app are kept.
 * 2. `seedDemoData` – FICTIONAL patients, chairs, assignments and movement
 *    history (development only). Runs only when the database has no chairs yet,
 *    so it never mixes with or overwrites real data.
 */

export interface CatalogSummary {
  departments: number;
  locations: number;
  models: number;
  seatSizes: number;
}

async function counts(prisma: PrismaClient): Promise<CatalogSummary> {
  const [departments, locations, models, seatSizes] = await Promise.all([
    prisma.department.count(),
    prisma.location.count(),
    prisma.wheelchairModel.count(),
    prisma.seatSize.count(),
  ]);
  return { departments, locations, models, seatSizes };
}

/** Creates missing catalog rows. Returns how many rows of each kind were added. */
export async function seedCatalogs(prisma: PrismaClient): Promise<CatalogSummary> {
  const before = await counts(prisma);

  for (const [i, d] of INITIAL_DEPARTMENTS.entries()) {
    const department = await prisma.department.upsert({
      where: { name: d.name },
      update: {},
      create: { name: d.name, sortOrder: i + 1 },
    });
    // Every department is also a location.
    const location = await prisma.location.findUnique({ where: { departmentId: department.id } });
    if (!location) {
      await prisma.location.create({
        data: { name: d.name, color: INITIAL_PLACE_COLORS[d.name]!, type: 'department', departmentId: department.id, sortOrder: i + 1 },
      });
    }
  }

  for (const [i, room] of INITIAL_STORAGE_ROOMS.entries()) {
    await prisma.location.upsert({
      where: { name: room.name },
      update: {},
      create: { name: room.name, color: INITIAL_PLACE_COLORS[room.name]!, type: 'storage', sortOrder: 100 + i + 1 },
    });
  }

  // The real accessories catalog starts with these; the user adds the rest in the app.
  for (const name of INITIAL_ACCESSORIES) {
    await prisma.accessoryType.upsert({ where: { name }, update: {}, create: { name } });
  }

  const modelsBefore = await prisma.wheelchairModel.count();
  for (const [i, m] of INITIAL_MODELS.entries()) {
    await prisma.wheelchairModel.upsert({ where: { name: m.name }, update: {}, create: { name: m.name, sortOrder: i + 1 } });
  }
  // A new install: a data migration that added a model to an EMPTY catalog ("כיסא קל משקל", 2026-12-08)
  // gave it order 1. When the starting catalog is created now, every starting model gets its place in the
  // list. An existing catalog (the user may have reordered it) is never touched.
  if (modelsBefore <= 1) {
    for (const [i, m] of INITIAL_MODELS.entries()) {
      await prisma.wheelchairModel.update({ where: { name: m.name }, data: { sortOrder: i + 1 } });
    }
  }

  for (const size of INITIAL_SEAT_SIZES) {
    await prisma.seatSize.upsert({
      where: { widthCm_depthCm: { widthCm: size.widthCm, depthCm: size.depthCm } },
      update: {},
      create: { widthCm: size.widthCm, depthCm: size.depthCm },
    });
  }

  const after = await counts(prisma);
  return {
    departments: after.departments - before.departments,
    locations: after.locations - before.locations,
    models: after.models - before.models,
    seatSizes: after.seatSizes - before.seatSizes,
  };
}

export type DemoSummary =
  | { skipped: true; reason: 'chairs-exist' }
  | { skipped: false; patients: number; wheelchairs: number; assignments: number; events: number };

/** Builds a lookup from demo slug ids to database ids. */
function mapIds<T extends { id: string }>(
  demoItems: T[],
  dbItems: Array<{ id: string }>,
  match: (demo: T, db: never) => boolean,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of demoItems) {
    const found = dbItems.find((row) => match(item, row as never));
    if (!found) throw new Error(`Seed: no database row for demo item ${item.id} – run the catalog seed first`);
    map.set(item.id, found.id);
  }
  return map;
}

const required = (map: Map<string, string>, key: string | null | undefined): string => {
  const value = key ? map.get(key) : undefined;
  if (!value) throw new Error(`Seed: unmapped demo id ${key}`);
  return value;
};

/**
 * Inserts the fictional demo dataset (same generator as the in-browser demo).
 * Requires `seedCatalogs` to have run. Does nothing if any chair exists.
 */
/**
 * Demo patients created before English names existed get theirs (only empty
 * fields of the fictional "הדגמה מטופל/ת NN" patients). Never in production.
 */
export async function fillDemoEnglishNames(prisma: PrismaClient): Promise<number> {
  refuseInProduction();
  const demo = createDemoData();
  let filled = 0;
  for (const p of demo.patients) {
    const { count } = await prisma.patient.updateMany({
      where: { firstName: p.firstName, lastName: p.lastName, firstNameEn: null, lastNameEn: null },
      data: { firstNameEn: p.firstNameEn ?? null, lastNameEn: p.lastNameEn ?? null },
    });
    filled += count;
  }
  return filled;
}

/** Phase 6d: demo data never reaches a production database, whatever calls it. */
export const DEMO_IN_PRODUCTION_MESSAGE = "Demo data is never added in production (NODE_ENV=production).";
function refuseInProduction(): void {
  if (process.env.NODE_ENV === "production") throw new Error(DEMO_IN_PRODUCTION_MESSAGE);
}

export async function seedDemoData(prisma: PrismaClient): Promise<DemoSummary> {
  refuseInProduction();
  if ((await prisma.wheelchair.count()) > 0) return { skipped: true, reason: 'chairs-exist' };

  const demo = createDemoData();

  // Demo-only accessories (the real accessories catalog starts empty).
  for (const a of demo.accessories) {
    await prisma.accessoryType.upsert({ where: { name: a.name }, update: {}, create: { name: a.name } });
  }

  const [departments, locations, models, seatSizes, accessories] = await Promise.all([
    prisma.department.findMany(),
    prisma.location.findMany(),
    prisma.wheelchairModel.findMany(),
    prisma.seatSize.findMany(),
    prisma.accessoryType.findMany(),
  ]);
  type Named = { name: string };
  const byName = (demoItem: Named, row: Named) => demoItem.name === row.name;
  const departmentIds = mapIds(demo.departments, departments, byName);
  const locationIds = mapIds(demo.locations, locations, byName);
  const modelIds = mapIds(demo.models, models, byName);
  const accessoryIds = mapIds(demo.accessories, accessories, byName);
  type Size = { widthCm: number; depthCm: number };
  const seatSizeIds = mapIds(demo.seatSizes, seatSizes, (d: Size, row: Size) => d.widthCm === row.widthCm && d.depthCm === row.depthCm);

  return prisma.$transaction(async (tx) => {
    const patientIds = new Map<string, string>();
    for (const p of demo.patients) {
      // Demo names are unique, so an existing patient with the same name is reused.
      const row =
        (await tx.patient.findFirst({ where: { firstName: p.firstName, lastName: p.lastName } })) ??
        (await tx.patient.create({
          data: {
            firstName: p.firstName,
            lastName: p.lastName,
            firstNameEn: p.firstNameEn ?? null,
            lastNameEn: p.lastNameEn ?? null,
            departmentId: required(departmentIds, p.departmentId),
            active: p.active,
            presence: p.active ? 'present' : 'left',
          },
        }));
      patientIds.set(p.id, row.id);
    }

    for (const w of demo.wheelchairs) {
      const assetNumber = Number(w.assetCode.replace(/\D/g, ''));
      if (formatAssetCode(assetNumber) !== w.assetCode) throw new Error(`Seed: bad demo chair code ${w.assetCode}`);
      await tx.wheelchair.create({
        data: {
          id: w.id,
          assetNumber,
          modelId: required(modelIds, w.modelId),
          seatSizeId: required(seatSizeIds, w.seatSizeId),
          storageLocationId: w.storageLocationId ? required(locationIds, w.storageLocationId) : null,
          manufacturer: w.manufacturer,
          serialNumber: w.serialNumber,
          acquisitionDate: w.acquisitionDate ? new Date(`${w.acquisitionDate}T00:00:00Z`) : null,
          footrestType: w.footrestType,
          armrestType: w.armrestType,
          notes: w.notes,
          condition: w.condition,
          lifecycle: w.lifecycle,
          retiredAt: w.retiredAt ? new Date(w.retiredAt) : null,
          retirementReason: w.retirementReason,
          createdAt: new Date(w.createdAt),
          accessories: { create: w.accessoryIds.map((id) => ({ accessoryTypeId: required(accessoryIds, id) })) },
        },
      });
    }

    for (const a of demo.assignments) {
      await tx.assignment.create({
        data: {
          wheelchairId: a.wheelchairId,
          patientId: required(patientIds, a.patientId),
          startedAt: new Date(a.startedAt),
          endedAt: a.endedAt ? new Date(a.endedAt) : null,
        },
      });
    }

    for (const e of demo.locationEvents) {
      await tx.locationEvent.create({
        data: {
          wheelchairId: e.wheelchairId,
          fromLocationId: e.fromLocationId ? required(locationIds, e.fromLocationId) : null,
          toLocationId: required(locationIds, e.toLocationId),
          at: new Date(e.at),
          reason: e.reason,
        },
      });
    }

    // Every demo chair in repair has its open repair (Phase 4b: in repair ⇔ an open repair).
    for (const w of demo.wheelchairs) {
      if (w.condition !== 'in_repair' || w.lifecycle !== 'active') continue;
      await tx.repair.create({
        data: { wheelchairId: w.id, openedAt: new Date(w.updatedAt), faultNote: 'תקלה לדוגמה (נתוני הדגמה)' },
      });
    }

    // Accessories belong to the patient (4R-e): the demo chairs' accessories go to their patients,
    // as the migration did for existing data.
    await tx.$executeRaw`
      INSERT INTO patient_accessories (patient_id, accessory_type_id)
      SELECT DISTINCT a.patient_id, wa.accessory_type_id
      FROM assignments a JOIN wheelchair_accessories wa ON wa.wheelchair_id = a.wheelchair_id
      WHERE a.ended_at IS NULL
      ON CONFLICT DO NOTHING`;

    // Explicit chair numbers were inserted: move the number sequence past them,
    // so the next chair added in the app gets the next free code.
    await tx.$executeRaw`SELECT setval(pg_get_serial_sequence('wheelchairs', 'asset_number'), (SELECT MAX(asset_number) FROM wheelchairs))`;

    return {
      skipped: false,
      patients: demo.patients.length,
      wheelchairs: demo.wheelchairs.length,
      assignments: demo.assignments.length,
      events: demo.locationEvents.length,
    };
  }, { timeout: 120_000, maxWait: 15_000 });
}
