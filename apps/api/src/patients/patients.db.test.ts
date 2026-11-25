import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PatientListItem, WheelchairListItem } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let physio: Awaited<ReturnType<typeof loginAs>>;
let board: Awaited<ReturnType<typeof loginAs>>;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  await seedDemoData(prisma);
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
  board = await loginAs(app, prisma, 'board', 'management');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const departmentId = async (name: string) => (await prisma.department.findUniqueOrThrow({ where: { name } })).id;
const form = async (over: Record<string, unknown> = {}) => ({
  internalId: 'P-NEW-1',
  firstName: 'דנה',
  lastName: 'כהן',
  departmentId: await departmentId('ספיר'),
  active: true,
  ...over,
});

describe('patients list – names shown "שם משפחה שם פרטי"', () => {
  it('lists active patients for every role, sorted by last name, with the current chair', async () => {
    const res = await board.get('/patients');
    expect(res.status).toBe(200);
    const items = res.body as PatientListItem[];
    expect(items).toHaveLength(29);
    expect(items[0]).toMatchObject({ internalId: 'P-DEMO-001', firstName: 'מטופל/ת 01', lastName: 'הדגמה', displayName: 'הדגמה מטופל/ת 01' });
    expect(items.filter((p) => p.currentChair).length).toBe(20);
    expect((await board.get('/patients?status=all')).body).toHaveLength(30);
  });

  it('searches by any part of the name in any order, or by internal ID; filters by department', async () => {
    for (const q of ['הדגמה 07', '07 הדגמה', 'P-DEMO-007']) {
      const items = (await physio.get(`/patients?q=${encodeURIComponent(q)}`)).body as PatientListItem[];
      expect(items.map((p) => p.internalId)).toEqual(['P-DEMO-007']);
    }
    const ward = (await physio.get(`/patients?department=${await departmentId('אודם')}`)).body as PatientListItem[];
    expect(ward.length).toBeGreaterThan(0);
    expect(ward.every((p) => p.departmentName === 'אודם')).toBe(true);
  });

  it('the chair list also finds chairs by the patient name, and titles use "שם משפחה שם פרטי"', async () => {
    const items = (await physio.get('/wheelchairs?q=P-DEMO-001')).body.items as WheelchairListItem[];
    expect(items).toHaveLength(1);
    expect(items[0]!.patient?.displayName).toBe('הדגמה מטופל/ת 01');
  });
});

describe('add / edit patients (physiotherapist and physio manager; management view-only)', () => {
  it('adds a patient; refuses management, a duplicate internal ID and invalid input (Hebrew)', async () => {
    const res = await physio.post('/patients', await form());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ displayName: 'כהן דנה', departmentName: 'ספיר', currentChair: null });
    expect(await prisma.auditLog.count({ where: { action: 'patient.created' } })).toBe(1);

    expect((await board.post('/patients', await form({ internalId: 'P-NEW-2' }))).status).toBe(403);
    const dup = await physio.post('/patients', await form());
    expect(dup.status).toBe(409);
    expect(dup.body.errors).toContainEqual({ path: 'internalId', message: 'המזהה הפנימי כבר קיים אצל מטופל/ת אחר/ת.' });
    const bad = await physio.post('/patients', { ...(await form({ internalId: 'P-NEW-3' })), firstName: '', departmentId: '' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.map((e: { path: string }) => e.path).sort()).toEqual(['departmentId', 'firstName']);
  });

  it('moving a patient to another department moves their chair, with a history and an audit entry', async () => {
    const patient = await prisma.patient.findUniqueOrThrow({
      where: { internalId: 'P-DEMO-001' },
      include: { department: true, assignments: { where: { endedAt: null } } },
    });
    const chairId = patient.assignments[0]!.wheelchairId;
    expect(patient.department.name).not.toBe('ספיר');

    const res = await physio.put(`/patients/${patient.id}`, {
      internalId: patient.internalId,
      firstName: patient.firstName,
      lastName: patient.lastName,
      departmentId: await departmentId('ספיר'),
      active: true,
    });
    expect(res.status).toBe(200);
    expect(res.body.departmentName).toBe('ספיר');

    const chair = (await physio.get(`/wheelchairs/${chairId}`)).body;
    expect(chair.location.name).toBe('ספיר');
    expect(chair.locationHistory[0]).toMatchObject({
      reason: 'העברת מטופל/ת בין מחלקות',
      fromLocationName: patient.department.name,
      toLocationName: 'ספיר',
      actor: physio.user.fullName,
    });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'patient.moved' } });
    expect(audit.after).toMatchObject({ department: 'ספיר' });
  });

  it('a patient without a chair moves without any chair history; renaming is audited before/after', async () => {
    const created = (await physio.post('/patients', await form())).body;
    const events = await prisma.locationEvent.count();
    await physio.put(`/patients/${created.id}`, await form({ departmentId: await departmentId('אודם'), lastName: 'לוי' })).expect(200);
    expect(await prisma.locationEvent.count()).toBe(events);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'patient.updated' } });
    expect(audit.before).toMatchObject({ lastName: 'כהן' });
    expect(audit.after).toMatchObject({ lastName: 'לוי' });
  });
});

describe('places ("מחלקות ומיקומים")', () => {
  it('overview: 10 departments with patients and chairs, 3 storage rooms with chairs', async () => {
    const { body } = await board.get('/places');
    expect(body.departments).toHaveLength(10);
    expect(body.storageRooms.map((s: { name: string }) => s.name)).toEqual(['מחסן פיזיותרפיה', 'מחסן מבואה', 'מחסן קומת כניסה']);
    const chairs = [...body.departments, ...body.storageRooms].reduce((s: number, p: { chairs: number }) => s + p.chairs, 0);
    const retired = await prisma.wheelchair.count({ where: { lifecycle: 'retired' } });
    expect(chairs).toBe(42 - retired);
  });

  it('adds and renames a department (its location follows); names must be unique; management 403', async () => {
    const added = await physio.post('/places/departments', { name: 'פנינה' });
    expect(added.status).toBe(201);
    const pnina = added.body.departments.find((d: { name: string }) => d.name === 'פנינה');
    expect(pnina).toBeTruthy();
    expect((await prisma.location.findUniqueOrThrow({ where: { id: pnina.locationId } })).name).toBe('פנינה');

    expect((await physio.post('/places/departments', { name: 'מחסן מבואה' })).status).toBe(409);
    await physio.patch(`/places/departments/${pnina.id}`, { name: 'פנינה חדשה' }).expect(200);
    expect((await prisma.location.findUniqueOrThrow({ where: { id: pnina.locationId } })).name).toBe('פנינה חדשה');
    expect((await board.post('/places/storage', { name: 'מחסן חדש' })).status).toBe(403);
  });

  it('a department or storage room in use cannot be deactivated; an empty one can (and is hidden from pickers)', async () => {
    const sapir = await departmentId('ספיר');
    const inUse = await physio.patch(`/places/departments/${sapir}`, { active: false });
    expect(inUse.status).toBe(409);
    expect(inUse.body.message).toContain('מטופלים פעילים');

    const store = await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } });
    expect((await physio.patch(`/places/storage/${store.id}`, { active: false })).status).toBe(409);

    const empty = (await physio.post('/places/storage', { name: 'מחסן זמני' })).body.storageRooms.find((s: { name: string }) => s.name === 'מחסן זמני');
    await physio.patch(`/places/storage/${empty.id}`, { active: false }).expect(200);
    const catalogs = (await physio.get('/catalogs')).body;
    expect(catalogs.locations.some((l: { name: string }) => l.name === 'מחסן זמני')).toBe(false);
    expect(await prisma.location.count({ where: { name: 'מחסן זמני' } })).toBe(1);
  });
});
