import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AuthUser, PatientListItem } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../test/db.ts';
import { createPrismaClient } from './prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from './seed/seed.ts';

/** Phase 4R (direction change, 2026-12-02): patient presence and the physiotherapist's own stars. */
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

const department = (name: string) => prisma.department.findUniqueOrThrow({ where: { name } });

describe('patient presence: במוסד / עתיד/ה להיכנס / עזב/ה את המוסד', () => {
  it('an expected patient is "active" (may get a chair and a request); presence follows every form', async () => {
    const sapir = await department('ספיר');
    const body = { firstName: 'עתידה', lastName: 'הגעה', departmentId: sapir.id };
    const expected = await physio.post('/patients', { ...body, presence: 'expected' });
    expect(expected.status, JSON.stringify(expected.body)).toBe(201);
    expect(expected.body as PatientListItem).toMatchObject({ presence: 'expected', active: true });

    // Listed with the patients in the institution; may get a chair.
    const listed = (await physio.get(`/patients?department=${sapir.id}`)).body as PatientListItem[];
    expect(listed.find((p) => p.id === expected.body.id)?.presence).toBe('expected');
    const chair = await prisma.wheelchair.findFirstOrThrow({ where: { lifecycle: 'active', condition: 'ready', assignments: { none: { endedAt: null } } } });
    expect((await physio.post('/assignments', { wheelchairId: chair.id, patientId: expected.body.id })).status).toBeLessThan(300);

    // Arrived; later left (the older "active" field still works).
    const arrived = await physio.put(`/patients/${expected.body.id}`, { ...body, presence: 'present' });
    expect(arrived.body).toMatchObject({ presence: 'present', active: true });
    const left = await physio.put(`/patients/${expected.body.id}`, { ...body, active: false });
    expect(left.body).toMatchObject({ presence: 'left', active: false });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'patient.updated', entityId: expected.body.id }, orderBy: { at: 'desc' } });
    expect(audit.after).toMatchObject({ presence: 'left', active: false });
  });

  it('the database never lets presence and active disagree', async () => {
    const p = await prisma.patient.findFirstOrThrow({ where: { active: true } });
    await expect(prisma.patient.update({ where: { id: p.id }, data: { presence: 'left' } })).rejects.toThrow();
    await expect(prisma.patient.update({ where: { id: p.id }, data: { active: false } })).rejects.toThrow();
  });
});

describe('stars: a user marks their own departments', () => {
  it('PUT /auth/me/departments saves, returns the user and is audited; unknown departments are refused', async () => {
    const sapir = await department('ספיר');
    const ruby = await department('אודם');
    const res = await physio.put('/auth/me/departments', { departmentIds: [sapir.id, ruby.id] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect([...(res.body as AuthUser).departmentIds].sort()).toEqual([sapir.id, ruby.id].sort());
    expect((await physio.get('/auth/me')).body.departmentIds).toHaveLength(2);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'user.updated', actorId: physio.user.id, targetUserId: physio.user.id } });
    expect(audit.after).toMatchObject({ departments: expect.arrayContaining(['ספיר', 'אודם']) });

    const unstarred = await physio.put('/auth/me/departments', { departmentIds: [ruby.id] });
    expect((unstarred.body as AuthUser).departmentIds).toEqual([ruby.id]);
    expect((await physio.put('/auth/me/departments', { departmentIds: ['nope'] })).status).toBe(400);
    // Only one's own: there is no user id in the address. Any logged-in user may use it (a preference).
    expect((await board.put('/auth/me/departments', { departmentIds: [] })).status).toBe(200);
  });
});

describe('maintenance form link ("הגדרות מוסד", 4R-d)', () => {
  const body = (maintenanceFormUrl: string | undefined) => ({ name: null, stripColor: '#a9b7a0', departmentColor: '#8b1a1a', maintenanceFormUrl });
  it('empty by default; https only; "" removes it; missing keeps it; audited', async () => {
    expect((await physio.get('/settings/institution')).body.maintenanceFormUrl).toBeNull();
    const bad = await board.put('/settings/institution', body('http://forms.example/x'));
    expect(bad.status).toBe(400);
    const saved = await board.put('/settings/institution', body('https://forms.example/maintenance'));
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.maintenanceFormUrl).toBe('https://forms.example/maintenance');
    // Everyone logged in reads it (the chair page opens it).
    expect((await physio.get('/settings/institution')).body.maintenanceFormUrl).toBe('https://forms.example/maintenance');
    expect((await board.put('/settings/institution', body(undefined))).body.maintenanceFormUrl).toBe('https://forms.example/maintenance');
    expect((await board.put('/settings/institution', body(''))).body.maintenanceFormUrl).toBeNull();
    const audit = await prisma.auditLog.findMany({ where: { action: 'settings.updated' }, orderBy: { at: 'asc' } });
    expect(audit[0]!.after).toMatchObject({ maintenanceFormUrl: 'https://forms.example/maintenance' });
  });
});
