import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { seedCatalogs } from '../seed/seed.ts';
import { createPrismaClient } from './create-client.ts';

/** Database-level rules from the hand-written part of the migration. */
const url = testDatabaseUrl();
const prisma = createPrismaClient(url);

async function fixture() {
  await seedCatalogs(prisma);
  const department = await prisma.department.findFirstOrThrow({ where: { name: 'ספיר' } });
  const model = await prisma.wheelchairModel.findFirstOrThrow();
  const size = await prisma.seatSize.findFirstOrThrow();
  const newChair = () => prisma.wheelchair.create({ data: { modelId: model.id, seatSizeId: size.id } });
  const newPatient = (n: number) =>
    prisma.patient.create({ data: { firstName: `בדיקה ${n}`, lastName: 'מטופל/ת', departmentId: department.id } });
  return { department, newChair, newPatient };
}

beforeEach(() => clearTestDatabase(prisma, url));
afterAll(() => prisma.$disconnect());

describe('assignment rules', () => {
  it('allows only one active assignment per chair', async () => {
    const { newChair, newPatient } = await fixture();
    const chair = await newChair();
    const [p1, p2] = [await newPatient(1), await newPatient(2)];
    await prisma.assignment.create({ data: { wheelchairId: chair.id, patientId: p1.id, startedAt: new Date() } });
    await expect(
      prisma.assignment.create({ data: { wheelchairId: chair.id, patientId: p2.id, startedAt: new Date() } }),
    ).rejects.toThrow();
  });

  it('allows only one active chair per patient', async () => {
    const { newChair, newPatient } = await fixture();
    const [c1, c2] = [await newChair(), await newChair()];
    const patient = await newPatient(1);
    await prisma.assignment.create({ data: { wheelchairId: c1.id, patientId: patient.id, startedAt: new Date() } });
    await expect(
      prisma.assignment.create({ data: { wheelchairId: c2.id, patientId: patient.id, startedAt: new Date() } }),
    ).rejects.toThrow();
  });

  it('keeps ended assignments as history and allows a new active one', async () => {
    const { newChair, newPatient } = await fixture();
    const chair = await newChair();
    const [p1, p2] = [await newPatient(1), await newPatient(2)];
    const started = new Date('2026-01-01T08:00:00Z');
    await prisma.assignment.create({
      data: { wheelchairId: chair.id, patientId: p1.id, startedAt: started, endedAt: new Date('2026-02-01T08:00:00Z') },
    });
    await prisma.assignment.create({ data: { wheelchairId: chair.id, patientId: p2.id, startedAt: new Date() } });
    expect(await prisma.assignment.count({ where: { wheelchairId: chair.id } })).toBe(2);
  });

  it('rejects an assignment that ends before it starts', async () => {
    const { newChair, newPatient } = await fixture();
    const chair = await newChair();
    const patient = await newPatient(1);
    await expect(
      prisma.assignment.create({
        data: { wheelchairId: chair.id, patientId: patient.id, startedAt: new Date('2026-02-01'), endedAt: new Date('2026-01-01') },
      }),
    ).rejects.toThrow();
  });
});

describe('location and chair rules', () => {
  it('a department location must link a department; a storage room must not', async () => {
    const { department } = await fixture();
    await expect(prisma.location.create({ data: { name: 'מחלקה בלי קישור', type: 'department', color: '#c62828', sortOrder: 50 } })).rejects.toThrow();
    const other = await prisma.department.create({ data: { name: 'מחלקת בדיקה', sortOrder: 50 } });
    await expect(
      prisma.location.create({ data: { name: 'מחסן עם מחלקה', type: 'storage', color: '#6d4c41', departmentId: other.id, sortOrder: 51 } }),
    ).rejects.toThrow();
    // One location per department.
    await expect(
      prisma.location.create({ data: { name: 'עוד מיקום לספיר', type: 'department', color: '#c62828', departmentId: department.id, sortOrder: 52 } }),
    ).rejects.toThrow();
  });

  it('a retired chair must have a retirement date', async () => {
    const { newChair } = await fixture();
    const chair = await newChair();
    await expect(prisma.wheelchair.update({ where: { id: chair.id }, data: { lifecycle: 'retired' } })).rejects.toThrow();
    await prisma.wheelchair.update({ where: { id: chair.id }, data: { lifecycle: 'retired', retiredAt: new Date() } });
  });

  it('seat sizes are unique and positive', async () => {
    await fixture();
    await expect(prisma.seatSize.create({ data: { widthCm: 45, depthCm: 40 } })).rejects.toThrow();
    await expect(prisma.seatSize.create({ data: { widthCm: 0, depthCm: 40 } })).rejects.toThrow();
  });

  it('a catalog row in use cannot be deleted', async () => {
    const { newChair } = await fixture();
    const chair = await newChair();
    await expect(prisma.wheelchairModel.delete({ where: { id: chair.modelId } })).rejects.toThrow();
  });
});
