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

describe('accessories belong to the patient (4R-e)', () => {
  it('chosen in the patient form (replace; missing = unchanged), audited, printed on the name label', async () => {
    const sapir = await department('ספיר');
    const [a, b] = await prisma.accessoryType.findMany({ where: { active: true }, orderBy: { name: 'asc' }, take: 2 });
    const body = { firstName: 'ציוד', lastName: 'בדיקה', departmentId: sapir.id };
    const created = await physio.post('/patients', { ...body, accessoryIds: [a!.id] });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect((created.body as PatientListItem).accessories.map((x) => x.id)).toEqual([a!.id]);
    const kept = await physio.put(`/patients/${created.body.id}`, { ...body });
    expect((kept.body as PatientListItem).accessories).toHaveLength(1);
    const both = await physio.put(`/patients/${created.body.id}`, { ...body, accessoryIds: [a!.id, b!.id] });
    expect((both.body as PatientListItem).accessories).toHaveLength(2);
    expect((await physio.put(`/patients/${created.body.id}`, { ...body, accessoryIds: ['nope'] })).status).toBe(400);
    const labels = await physio.post('/patients/name-labels', { ids: [created.body.id] });
    expect(labels.body[0].accessories.sort()).toEqual([a!.name, b!.name].sort());
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'patient.updated', entityId: created.body.id }, orderBy: { at: 'desc' } });
    expect(audit.after).toMatchObject({ accessories: expect.arrayContaining([a!.name, b!.name]) });
  });

  it('the demo data: the accessories of assigned chairs went to their patients', async () => {
    const withChairAccessories = await prisma.wheelchairAccessory.findMany({ where: { wheelchair: { assignments: { some: { endedAt: null } } } }, include: { wheelchair: { include: { assignments: { where: { endedAt: null } } } } } });
    expect(withChairAccessories.length).toBeGreaterThan(0);
    for (const wa of withChairAccessories) {
      const patientId = wa.wheelchair.assignments[0]!.patientId;
      expect(await prisma.patientAccessory.count({ where: { patientId, accessoryTypeId: wa.accessoryTypeId } })).toBe(1);
    }
  });
});

describe('private chairs (4R-e)', () => {
  const chairBody = async (extra: Record<string, unknown>) => {
    const model = await prisma.wheelchairModel.findFirstOrThrow();
    const size = await prisma.seatSize.findFirstOrThrow();
    return { modelId: model.id, seatSizeId: size.id, condition: 'ready', storageLocationId: '', manufacturer: '', serialNumber: '', acquisitionDate: '', footrestType: '', armrestType: '', notes: '', ...extra };
  };
  const newPatient = async (name: string) =>
    prisma.patient.create({ data: { firstName: name, lastName: 'פרטי', departmentId: (await department('ספיר')).id } });

  it('is created with its owner (assigned at once), is never assignable or movable, and leaves with its owner', async () => {
    const owner = await newPatient('בעלים');
    const missing = await physio.post('/wheelchairs', await chairBody({ ownership: 'private' }));
    expect(missing.status).toBe(400);
    const created = await physio.post('/wheelchairs', await chairBody({ ownership: 'private', ownerPatientId: owner.id }));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body).toMatchObject({ ownership: 'private', ownerPatientId: owner.id, storageLocationId: null });
    const detail = (await physio.get(`/wheelchairs/${created.body.id}`)).body;
    expect(detail.currentAssignment.patientId).toBe(owner.id);
    expect(detail.status).toBe('assigned');

    // Not in the dashboard counts; one small line.
    expect((await physio.get('/dashboard')).body.privateChairs).toBe(1);
    // Never given to someone else, never returned, the owner gets no other chair while it is private.
    const other = await newPatient('אחר');
    const chain = await physio.post('/assignments/chain', { links: [{ patientId: other.id, wheelchairId: created.body.id }] });
    expect(chain.status).toBe(409);
    const storage = (await prisma.location.findFirstOrThrow({ where: { type: 'storage' } })).id;
    expect((await physio.post(`/wheelchairs/${created.body.id}/return`, { storageLocationId: storage, condition: 'ready' })).status).toBe(409);
    const free = await prisma.wheelchair.findFirstOrThrow({ where: { lifecycle: 'active', condition: 'ready', ownership: 'institution', assignments: { none: { endedAt: null } } } });
    const replace = await physio.post('/assignments/chain', { links: [{ patientId: owner.id, wheelchairId: free.id }], oldChair: { storageLocationId: storage, condition: 'ready' } });
    expect(replace.status).toBe(409);

    // The owner leaves: the chair leaves with them (retired with the reason), nothing deleted.
    const left = await physio.put(`/patients/${owner.id}`, { firstName: 'בעלים', lastName: 'פרטי', departmentId: owner.departmentId, presence: 'left' });
    expect(left.status, JSON.stringify(left.body)).toBe(200);
    const after = (await physio.get(`/wheelchairs/${created.body.id}`)).body;
    expect(after.status).toBe('retired');
    expect(after.wheelchair.retirementReason).toBe('כיסא פרטי – יצא עם המטופל/ת');
    expect(after.currentAssignment).toBeNull();
    expect(after.assignmentHistory).toHaveLength(1);
  });

  it('an assigned chair may be marked "פרטי" (its patient becomes the owner); an unassigned one may not', async () => {
    const owner = await newPatient('בעלים2');
    const free = await prisma.wheelchair.findFirstOrThrow({ where: { lifecycle: 'active', condition: 'ready', assignments: { none: { endedAt: null } } }, include: { model: true } });
    const body = await chairBody({ modelId: free.modelId, seatSizeId: free.seatSizeId, storageLocationId: free.storageLocationId, ownership: 'private' });
    const refused = await physio.put(`/wheelchairs/${free.id}`, body);
    expect(refused.status).toBe(400);
    expect((await physio.post('/assignments', { wheelchairId: free.id, patientId: owner.id })).status).toBe(200);
    const marked = await physio.put(`/wheelchairs/${free.id}`, { ...body, storageLocationId: '' });
    expect(marked.status, JSON.stringify(marked.body)).toBe(200);
    expect(marked.body).toMatchObject({ ownership: 'private', ownerPatientId: owner.id });
    const back = await physio.put(`/wheelchairs/${free.id}`, { ...body, storageLocationId: '', ownership: 'institution' });
    expect(back.body).toMatchObject({ ownership: 'institution', ownerPatientId: null });
  });

  it('a temporary chair while the private chair is in repair: tag data, bell for the managers until it is returned', async () => {
    const owner = await newPatient('זמני');
    const priv = (await physio.post('/wheelchairs', await chairBody({ ownership: 'private', ownerPatientId: owner.id }))).body;
    const free = await prisma.wheelchair.findFirstOrThrow({ where: { lifecycle: 'active', condition: 'ready', ownership: 'institution', assignments: { none: { endedAt: null } } } });
    const storage = (await prisma.location.findFirstOrThrow({ where: { type: 'storage' } })).id;
    // Not in repair: no other chair.
    expect((await physio.post('/assignments', { wheelchairId: free.id, patientId: owner.id })).status).toBe(409);
    await physio.post(`/wheelchairs/${priv.id}/repairs`, { note: 'גלגל' }).expect(200);
    const temp = await physio.post('/assignments', { wheelchairId: free.id, patientId: owner.id });
    expect(temp.status, JSON.stringify(temp.body)).toBe(200);
    expect(temp.body).toMatchObject({ temporary: true, firstChair: false });
    // Only one temporary chair.
    const second = await prisma.wheelchair.findFirstOrThrow({ where: { lifecycle: 'active', condition: 'ready', ownership: 'institution', assignments: { none: { endedAt: null } } } });
    expect((await physio.post('/assignments', { wheelchairId: second.id, patientId: owner.id })).status).toBe(409);
    // The private chair stays the patient's chair; the temporary one is shown separately.
    const p = (await physio.get(`/patients/${owner.id}`)).body as PatientListItem;
    expect(p.currentChair?.id).toBe(priv.id);
    expect(p.temporaryChair?.id).toBe(free.id);
    // Never in a chain.
    const other = await newPatient('שרשרת');
    expect((await physio.post('/assignments/chain', { links: [{ patientId: other.id, wheelchairId: free.id }] })).status).toBe(409);

    // A physio manager to receive the reminder.
    const manager = await loginAs(app, prisma, 'manager', 'physio_manager');
    const back = await physio.post(`/wheelchairs/${priv.id}/repairs/close`, {});
    expect(back.status).toBe(200);
    expect(back.body.temporaryChair).toMatchObject({ id: free.id });
    const bell = (await manager.get('/notifications')).body;
    expect(bell.items.find((n: { kind: string }) => n.kind === 'temporary_chair_return')).toMatchObject({ chair: { id: free.id, holder: { id: owner.id } } });
    // Returning the temporary chair resolves the reminder.
    expect((await physio.post(`/wheelchairs/${free.id}/return`, { storageLocationId: storage, condition: 'ready' })).status).toBe(200);
    expect((await manager.get('/notifications')).body.items.some((n: { kind: string }) => n.kind === 'temporary_chair_return')).toBe(false);
    const after = (await physio.get(`/patients/${owner.id}`)).body as PatientListItem;
    expect(after.temporaryChair).toBeNull();
    expect(after.currentChair?.id).toBe(priv.id);
  });
});
