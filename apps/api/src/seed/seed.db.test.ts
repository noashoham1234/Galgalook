import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { INITIAL_MODELS } from '@galgalook/shared';
import { DEMO_IN_PRODUCTION_MESSAGE, fillDemoEnglishNames, seedCatalogs, seedDemoData } from './seed.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);

beforeEach(() => clearTestDatabase(prisma, url));
afterAll(() => prisma.$disconnect());

describe('seedCatalogs', () => {
  it('creates the real catalogs: 10 departments (each a location), 3 storage rooms, 7 models (+ כיסא קל משקל 2026-12-08), 6 sizes (60X45 since 2026-12-07), the first accessory', async () => {
    await seedCatalogs(prisma);
    const departments = await prisma.department.findMany({ orderBy: { sortOrder: 'asc' }, include: { location: true } });
    expect(departments.map((d) => d.name)).toEqual(['אודם', 'אחלמה', 'לשם', 'ברקת', 'יהלום', 'תרשיש', 'ספיר', 'ענבר', 'טופז', 'שוהם']);
    expect(departments.every((d) => d.location?.type === 'department' && d.location.name === d.name)).toBe(true);
    const storage = await prisma.location.findMany({ where: { type: 'storage' }, orderBy: { sortOrder: 'asc' } });
    expect(storage.map((l) => l.name)).toEqual(['מחסן פיזיותרפיה', 'מחסן מבואה', 'מחסן קומת כניסה']);
    expect(await prisma.location.count()).toBe(13);
    expect(await prisma.wheelchairModel.count()).toBe(7);
    expect(await prisma.seatSize.count()).toBe(6);
    expect((await prisma.accessoryType.findMany()).map((a) => a.name)).toEqual(['כרית ויסקואלסטית']);
  });

  it('a new install: the model a data migration put into the empty catalog (order 1) ends up in its place – last', async () => {
    await prisma.wheelchairModel.create({ data: { name: 'כיסא קל משקל', sortOrder: 1 } });
    await seedCatalogs(prisma);
    const models = await prisma.wheelchairModel.findMany({ orderBy: { sortOrder: 'asc' } });
    expect(models.map((m) => m.name)).toEqual(INITIAL_MODELS.map((m) => m.name));
    expect(new Set(models.map((m) => m.sortOrder)).size).toBe(models.length);
  });

  it('is safe to run again: adds nothing and keeps later edits', async () => {
    await seedCatalogs(prisma);
    await prisma.wheelchairModel.update({ where: { name: 'TIS' }, data: { sortOrder: 99 } });
    const second = await seedCatalogs(prisma);
    expect(second).toEqual({ departments: 0, locations: 0, models: 0, seatSizes: 0 });
    expect((await prisma.wheelchairModel.findUniqueOrThrow({ where: { name: 'TIS' } })).sortOrder).toBe(99);
  });
});

describe('seedDemoData', () => {
  it('6d: never in production – nothing is written (catalogs still are)', async () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await seedCatalogs(prisma);
      await expect(seedDemoData(prisma)).rejects.toThrow(DEMO_IN_PRODUCTION_MESSAGE);
      await expect(fillDemoEnglishNames(prisma)).rejects.toThrow(DEMO_IN_PRODUCTION_MESSAGE);
      expect(await prisma.wheelchair.count()).toBe(0);
      expect(await prisma.patient.count()).toBe(0);
      expect(await prisma.wheelchairModel.count()).toBeGreaterThan(0);
    } finally {
      process.env.NODE_ENV = before;
    }
  });


  it('adds the fictional demo dataset once, and never when chairs already exist', async () => {
    await seedCatalogs(prisma);
    const first = await seedDemoData(prisma);
    expect(first).toMatchObject({ skipped: false, wheelchairs: 42, patients: 30 });
    expect(await prisma.wheelchair.count()).toBe(42);

    const second = await seedDemoData(prisma);
    expect(second).toEqual({ skipped: true, reason: 'chairs-exist' });
    expect(await prisma.wheelchair.count()).toBe(42);
  });

  it('keeps the chair numbers and continues numbering after them', async () => {
    await seedCatalogs(prisma);
    await seedDemoData(prisma);
    const numbers = (await prisma.wheelchair.findMany({ select: { assetNumber: true }, orderBy: { assetNumber: 'asc' } })).map((w) => w.assetNumber);
    expect(numbers).toEqual(Array.from({ length: 42 }, (_, i) => i + 1));

    const model = await prisma.wheelchairModel.findFirstOrThrow();
    const size = await prisma.seatSize.findFirstOrThrow();
    const next = await prisma.wheelchair.create({ data: { modelId: model.id, seatSizeId: size.id } });
    expect(next.assetNumber).toBe(43);
  });

  it('stores a storage room only for unassigned chairs', async () => {
    await seedCatalogs(prisma);
    await seedDemoData(prisma);
    const chairs = await prisma.wheelchair.findMany({
      include: { storageLocation: true, assignments: { where: { endedAt: null } } },
    });
    const assigned = chairs.filter((c) => c.assignments.length > 0);
    const unassignedActive = chairs.filter((c) => c.assignments.length === 0 && c.lifecycle === 'active');
    expect(assigned.length).toBe(20);
    expect(assigned.every((c) => c.storageLocationId === null)).toBe(true);
    expect(unassignedActive.every((c) => c.storageLocation?.type === 'storage')).toBe(true);
    expect(chairs.some((c) => c.assignments.length > 0 && c.condition === 'in_repair')).toBe(true);
  });
});
