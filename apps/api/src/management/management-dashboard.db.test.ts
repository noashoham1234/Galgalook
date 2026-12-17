import type { NestExpressApplication } from '@nestjs/platform-express';
import { jerusalemDayStart, type ManagementDashboard } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs } from '../seed/seed.ts';
import { buildManagementDashboard } from './management-dashboard.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
const DAY = 86_400_000;
/** "Now" of the calculated tests: the middle of the 4th quarter. */
const NOW = new Date('2026-11-20T10:00:00Z');

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

let counter = 0;
async function setup() {
  const model = await prisma.wheelchairModel.findUniqueOrThrow({ where: { name: 'TIS' } });
  const size = await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 45, depthCm: 40 } });
  const storage = await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } });
  const sapir = await prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } });
  const odem = await prisma.department.findUniqueOrThrow({ where: { name: 'אודם' } });
  const patient = (departmentId: string) => prisma.patient.create({ data: { firstName: `סודי ${++counter}`, lastName: 'שםחסוי', departmentId } });
  const chair = (data: object = {}) =>
    prisma.wheelchair.create({ data: { modelId: model.id, seatSizeId: size.id, storageLocationId: storage.id, createdAt: new Date('2026-03-01T08:00:00Z'), ...data } });
  const assigned = async (departmentId: string, data: object = {}, owner = false) => {
    const p = await patient(departmentId);
    const c = await chair({ storageLocationId: null, ...(owner ? { ownership: 'private', ownerPatientId: p.id } : {}), ...data });
    await prisma.assignment.create({ data: { wheelchairId: c.id, patientId: p.id, startedAt: new Date('2026-03-02T08:00:00Z') } });
    return { chair: c, patient: p };
  };
  const repair = (wheelchairId: string, days: number) => prisma.repair.create({ data: { wheelchairId, openedAt: new Date(NOW.getTime() - days * DAY) } });
  return { model, size, sapir, odem, patient, chair, assigned, repair };
}

describe('the management dashboard (2026-12-17)', () => {
  it('chairs: private ones are part of the total; in use + available + in repair = total; retired never', async () => {
    const s = await setup();
    await s.assigned(s.sapir.id);
    await s.assigned(s.sapir.id);
    await s.assigned(s.sapir.id, {}, true);
    const broken = await s.assigned(s.odem.id, { condition: 'in_repair' }, true);
    await s.repair(broken.chair.id, 31);
    const brokenToo = await s.chair({ condition: 'in_repair' });
    await s.repair(brokenToo.id, 29);
    await s.chair({ createdAt: new Date('2026-10-01T06:00:00Z') });
    await s.chair({ lifecycle: 'retired', retiredAt: new Date('2026-05-01T08:00:00Z'), retirementReason: 'שבר', storageLocationId: null });

    const d = await buildManagementDashboard(prisma, false, NOW);
    expect(d.chairs).toEqual({ total: 6, addedThisQuarter: 1, inUse: 3, inUsePercent: 50, available: 1, inRepair: 2, repairOverdue: 1, private: 2 });
    expect(d.chairs.inUse + d.chairs.available + d.chairs.inRepair).toBe(d.chairs.total);
    // Chairs of the patients of each department (in repair too), most first; every active department is there.
    expect(d.byDepartment).toHaveLength(10);
    expect(d.byDepartment.slice(0, 2)).toEqual([
      { departmentId: s.sapir.id, name: 'ספיר', institution: 2, private: 1 },
      { departmentId: s.odem.id, name: 'אודם', institution: 0, private: 1 },
    ]);
    // "הנהלה בכירה" gets nothing about requests.
    expect(d.physio).toBeUndefined();
    expect(d.requests).toBeUndefined();
  });

  it('bought / retired per quarter of the year: acquisition date and retirement date, institution chairs only', async () => {
    const s = await setup();
    for (const day of ['2025-12-31', '2026-01-01', '2026-03-31', '2026-04-01', '2026-12-31', '2027-01-01']) await s.chair({ acquisitionDate: new Date(`${day}T00:00:00Z`) });
    await s.assigned(s.sapir.id, { acquisitionDate: new Date('2026-02-01T00:00:00Z') }, true);
    const gone = (retiredAt: Date) => s.chair({ lifecycle: 'retired', retiredAt, retirementReason: 'ישן', storageLocationId: null });
    // Midnight in Israel belongs to the new quarter.
    await gone(new Date(jerusalemDayStart('2026-07-01').getTime() - 1000));
    await gone(jerusalemDayStart('2026-07-01'));
    const d = await buildManagementDashboard(prisma, false, NOW);
    expect(d.year).toBe(2026);
    expect(d.quarters).toEqual([
      { quarter: 1, purchased: 2, retired: 0 },
      { quarter: 2, purchased: 1, retired: 1 },
      { quarter: 3, purchased: 0, retired: 1 },
      { quarter: 4, purchased: 1, retired: 0 },
    ]);
  });

  it('"מנהל/ת מוסד": the requests to physiotherapy of the quarter and the chairs to order – never a patient name', async () => {
    const s = await setup();
    const user = (await loginAs(app, prisma, 'board', 'management')).user;
    const p = await s.patient(s.sapir.id);
    const physio = (iso: string, source: 'family' | 'private_caregiver', done?: string, taken = false) =>
      prisma.physioRequest.create({
        data: {
          patientId: p.id, source, content: 'תוכן חסוי', createdById: user.id, createdAt: new Date(iso),
          ...(done
            ? { status: 'done', takenAt: new Date(done), takenById: user.id, doneAt: new Date(done), doneById: user.id }
            : taken
              ? { status: 'in_progress', takenAt: new Date(iso), takenById: user.id }
              : {}),
        },
      });
    await physio('2026-09-20T08:00:00Z', 'family'); // an older one, still open
    await physio('2026-10-05T08:00:00Z', 'family', '2026-10-06T08:00:00Z');
    await physio('2026-10-07T08:00:00Z', 'private_caregiver', '2026-10-09T08:00:00Z');
    await physio('2026-11-01T08:00:00Z', 'family', undefined, true);
    await physio('2026-11-02T08:00:00Z', 'family');

    const request = async (daysAgo: number, data: object = {}) =>
      prisma.chairRequest.create({
        data: { patientId: (await s.patient(s.odem.id)).id, modelId: s.model.id, seatSizeId: s.size.id, requestedById: user.id, createdAt: new Date(NOW.getTime() - daysAgo * DAY - 1000), ...data },
      });
    const changed = (daysAgo: number) => ({ statusChangedAt: new Date(NOW.getTime() - daysAgo * DAY - 1000), statusChangedById: user.id });
    await request(1);
    // An old "הוזמן" request is still waiting.
    await request(6, { note: 'כיסא קיים הוצא משימוש', status: 'ordered', orderedAt: new Date(NOW.getTime() - 5 * DAY), ...changed(5) });
    await request(30, { status: 'received', ...changed(20) });
    await request(40, { status: 'received', ...changed(20) });
    await request(50, { status: 'cancelled', ...changed(20) });

    const d = await buildManagementDashboard(prisma, true, NOW);
    expect(d.physio).toEqual({ sent: 4, openNow: 3, averageHours: 36, byStatus: { requested: 1, in_progress: 1, done: 2 }, bySource: { family: 3, private_caregiver: 1 } });
    expect(d.requests!.waiting.map((r) => [r.modelName, r.seatSizeLabel, r.departmentName, r.reason, r.days])).toEqual([
      ['TIS', '45X40', 'אודם', 'כיסא קיים הוצא משימוש', 6],
      ['TIS', '45X40', 'אודם', null, 1],
    ]);
    expect(d.requests!.averageDays).toBeCloseTo(15, 5);
    expect(JSON.stringify(d)).not.toContain('שםחסוי');
    expect(JSON.stringify(d)).not.toContain('תוכן חסוי');
  });

  it('the server decides by role: "הנהלה בכירה" gets only the chairs; physiotherapy is refused', async () => {
    const board = await loginAs(app, prisma, 'board', 'management');
    const senior = await loginAs(app, prisma, 'senior', 'senior_management');
    const physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
    const full = (await board.get('/dashboard/management')).body as ManagementDashboard;
    expect(full.physio).toBeDefined();
    expect(full.requests).toEqual({ waiting: [], averageDays: null });
    const res = await senior.get('/dashboard/management');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['byDepartment', 'chairs', 'quarters', 'year']);
    // The other dashboard (with patient names in the moves) stays closed for it.
    expect((await senior.get('/dashboard')).status).toBe(403);
    expect((await physio.get('/dashboard/management')).status).toBe(403);
  });
});
