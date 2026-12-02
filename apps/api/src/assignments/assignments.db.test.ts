import type { NestExpressApplication } from '@nestjs/platform-express';
import { ASSIGNMENT_MESSAGES, ASSIGNMENT_MOVE_REASONS, type PatientDetail, type WheelchairDetail } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let physio: Awaited<ReturnType<typeof loginAs>>;
let counter = 0;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  await seedDemoData(prisma);
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const locationId = async (name: string) => (await prisma.location.findUniqueOrThrow({ where: { name } })).id;

/** A free (active, ready, unassigned) chair from the demo data. */
async function freeChair(skip = 0) {
  const chairs = await prisma.wheelchair.findMany({
    where: { lifecycle: 'active', condition: 'ready', assignments: { none: { endedAt: null } } },
    orderBy: { assetNumber: 'asc' },
  });
  return chairs[skip]!;
}

/** A new patient without a chair, in ספיר. */
async function newPatient(active = true) {
  const department = await prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } });
  return prisma.patient.create({ data: { firstName: `בדיקה ${++counter}`, lastName: 'שיוך', departmentId: department.id, active, presence: active ? 'present' : 'left' } });
}

const chairDetail = async (id: string) => (await physio.get(`/wheelchairs/${id}`)).body as WheelchairDetail;
const patientDetail = async (id: string) => (await physio.get(`/patients/${id}`)).body as PatientDetail;

describe('POST /assignments', () => {
  it('assigns an available chair: the chair is in the patient department, with history, note and audit', async () => {
    const chair = await freeChair();
    const patient = await newPatient();
    const res = await physio.post('/assignments', { wheelchairId: chair.id, patientId: patient.id, note: 'כרית הועברה איתו' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ patientId: patient.id, patientDisplayName: `שיוך ${patient.firstName}`, departmentName: 'ספיר', wheelchairId: chair.id, returned: null, firstChair: true });

    const detail = await chairDetail(chair.id);
    expect(detail.status).toBe('assigned');
    expect(detail.wheelchair.storageLocationId).toBeNull();
    expect(detail.location?.name).toBe('ספיר');
    expect(detail.currentAssignment).toMatchObject({ patientId: patient.id, startNote: 'כרית הועברה איתו', assignedBy: 'physio', endedBy: null });
    expect(detail.locationHistory[0]).toMatchObject({ toLocationName: 'ספיר', reason: ASSIGNMENT_MOVE_REASONS.assigned, actor: 'physio' });

    const p = await patientDetail(patient.id);
    expect(p.currentChair).toMatchObject({ id: chair.id, status: 'assigned' });
    expect(p.assignments[0]).toMatchObject({ wheelchairId: chair.id, startNote: 'כרית הועברה איתו', endedAt: null });

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'assignment.created', entityId: chair.id } });
    expect(audit.actorId).toBe(physio.user.id);
  });

  it('refuses chairs that are in repair, retired or taken, and patients who left or already have a chair', async () => {
    const patient = await newPatient();
    const inRepair = await prisma.wheelchair.findFirstOrThrow({ where: { lifecycle: 'active', condition: 'in_repair', assignments: { none: { endedAt: null } } } });
    const retired = await prisma.wheelchair.findFirstOrThrow({ where: { lifecycle: 'retired' } });
    const taken = await prisma.wheelchair.findFirstOrThrow({ where: { assignments: { some: { endedAt: null } } } });
    const expectConflict = async (wheelchairId: string, patientId: string, message: string) => {
      const res = await physio.post('/assignments', { wheelchairId, patientId });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe(message);
    };
    await expectConflict(inRepair.id, patient.id, ASSIGNMENT_MESSAGES.chairInRepair);
    await expectConflict(retired.id, patient.id, ASSIGNMENT_MESSAGES.chairRetired);
    await expectConflict(taken.id, patient.id, ASSIGNMENT_MESSAGES.chairTaken);

    const left = await newPatient(false);
    await expectConflict((await freeChair()).id, left.id, ASSIGNMENT_MESSAGES.patientLeft);

    const withChair = await prisma.patient.findFirstOrThrow({ where: { active: true, assignments: { some: { endedAt: null } } } });
    await expectConflict((await freeChair()).id, withChair.id, ASSIGNMENT_MESSAGES.patientHasChair);

    expect((await physio.post('/assignments', { wheelchairId: 'nope', patientId: patient.id })).status).toBe(404);
    expect((await physio.post('/assignments', { wheelchairId: (await freeChair()).id, patientId: 'nope' })).status).toBe(404);
    // Nothing was written for the refused attempts.
    expect(await prisma.assignment.count({ where: { patientId: patient.id } })).toBe(0);
  });

  it('two people assigning the same chair at the same moment: exactly one wins', async () => {
    const chair = await freeChair();
    const [a, b] = [await newPatient(), await newPatient()];
    const results = await Promise.all([
      physio.post('/assignments', { wheelchairId: chair.id, patientId: a.id }),
      physio.post('/assignments', { wheelchairId: chair.id, patientId: b.id }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.assignment.count({ where: { wheelchairId: chair.id, endedAt: null } })).toBe(1);
  });
});

describe('POST /wheelchairs/:id/return', () => {
  async function assigned() {
    const chair = await freeChair();
    const patient = await newPatient();
    await physio.post('/assignments', { wheelchairId: chair.id, patientId: patient.id });
    return { chair, patient };
  }

  it('"הכיסא תקין": the chair is available in the chosen storage room; the patient keeps the history', async () => {
    const { chair, patient } = await assigned();
    const storage = await locationId('מחסן פיזיותרפיה');
    const res = await physio.post(`/wheelchairs/${chair.id}/return`, { storageLocationId: storage, condition: 'ready', note: 'הוחזר מהמחלקה' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ wheelchairId: null, returned: { wheelchairId: chair.id, storageName: 'מחסן פיזיותרפיה', condition: 'ready' } });

    const detail = await chairDetail(chair.id);
    expect(detail.status).toBe('available');
    expect(detail.location?.name).toBe('מחסן פיזיותרפיה');
    expect(detail.currentAssignment).toBeNull();
    expect(detail.assignmentHistory[0]).toMatchObject({ endNote: 'הוחזר מהמחלקה', endCondition: 'ready', endedBy: 'physio' });
    expect(detail.locationHistory[0]).toMatchObject({ fromLocationName: 'ספיר', toLocationName: 'מחסן פיזיותרפיה', reason: ASSIGNMENT_MOVE_REASONS.returned });

    const p = await patientDetail(patient.id);
    expect(p.currentChair).toBeNull();
    expect(p.assignments[0]).toMatchObject({ endNote: 'הוחזר מהמחלקה', endCondition: 'ready' });
    expect(await prisma.auditLog.count({ where: { action: 'assignment.ended', entityId: chair.id } })).toBe(1);
  });

  it('"צריך תיקון": the chair is in repair in that storage room', async () => {
    const { chair } = await assigned();
    const res = await physio.post(`/wheelchairs/${chair.id}/return`, { storageLocationId: await locationId('מחסן מבואה'), condition: 'in_repair', note: 'בלם שבור' });
    expect(res.status).toBe(200);
    const detail = await chairDetail(chair.id);
    expect(detail.status).toBe('in_repair');
    expect(detail.location?.name).toBe('מחסן מבואה');
  });

  it('works for the chair of a patient who left; refuses a chair that is not assigned or a non-storage place', async () => {
    const { chair, patient } = await assigned();
    await prisma.patient.update({ where: { id: patient.id }, data: { active: false, presence: 'left' } });
    const ward = await locationId('ספיר');
    const bad = await physio.post(`/wheelchairs/${chair.id}/return`, { storageLocationId: ward, condition: 'ready' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors[0]).toMatchObject({ path: 'storageLocationId' });
    const missing = await physio.post(`/wheelchairs/${chair.id}/return`, { storageLocationId: ward });
    expect(missing.status).toBe(400);

    const storage = await locationId('מחסן מבואה');
    expect((await physio.post(`/wheelchairs/${chair.id}/return`, { storageLocationId: storage, condition: 'ready' })).status).toBe(200);
    const again = await physio.post(`/wheelchairs/${chair.id}/return`, { storageLocationId: storage, condition: 'ready' });
    expect(again.status).toBe(409);
    expect(again.body.message).toBe(ASSIGNMENT_MESSAGES.chairNotAssigned);

    // A patient who had a chair before already has a name label: firstChair is false.
    await prisma.patient.update({ where: { id: patient.id }, data: { active: true, presence: 'present' } });
    const secondTime = await physio.post('/assignments', { wheelchairId: chair.id, patientId: patient.id });
    expect(secondTime.status).toBe(200);
    expect(secondTime.body.firstChair).toBe(false);
  });
});

describe('POST /patients/:id/replace-chair', () => {
  it('returns the old chair and assigns the new one in one step', async () => {
    const [oldChair, newChair] = [await freeChair(0), await freeChair(1)];
    const patient = await newPatient();
    await physio.post('/assignments', { wheelchairId: oldChair.id, patientId: patient.id });
    const res = await physio.post(`/patients/${patient.id}/replace-chair`, {
      wheelchairId: newChair.id,
      storageLocationId: await locationId('מחסן קומת כניסה'),
      condition: 'in_repair',
      note: 'צריך כיסא רחב יותר',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.firstChair).toBe(false);
    expect(res.body).toMatchObject({ wheelchairId: newChair.id, returned: { wheelchairId: oldChair.id, storageName: 'מחסן קומת כניסה', condition: 'in_repair' } });

    expect((await chairDetail(oldChair.id)).status).toBe('in_repair');
    expect((await chairDetail(oldChair.id)).location?.name).toBe('מחסן קומת כניסה');
    const now = await chairDetail(newChair.id);
    expect(now.status).toBe('assigned');
    expect(now.locationHistory[0]?.reason).toBe(ASSIGNMENT_MOVE_REASONS.replacedIn);
    const p = await patientDetail(patient.id);
    expect(p.assignments.map((a) => a.wheelchairId)).toEqual([newChair.id, oldChair.id]);
    expect(await prisma.auditLog.count({ where: { action: 'assignment.replaced', entityId: patient.id } })).toBe(1);
  });

  it('changes nothing when the new chair is not available, is the same chair, or the patient left', async () => {
    const oldChair = await freeChair(0);
    const patient = await newPatient();
    await physio.post('/assignments', { wheelchairId: oldChair.id, patientId: patient.id });
    const storage = await locationId('מחסן מבואה');
    const taken = await prisma.wheelchair.findFirstOrThrow({ where: { assignments: { some: { endedAt: null, patientId: { not: patient.id } } } } });

    const busy = await physio.post(`/patients/${patient.id}/replace-chair`, { wheelchairId: taken.id, storageLocationId: storage, condition: 'ready' });
    expect(busy.status).toBe(409);
    expect(busy.body.message).toBe(ASSIGNMENT_MESSAGES.chairTaken);
    const same = await physio.post(`/patients/${patient.id}/replace-chair`, { wheelchairId: oldChair.id, storageLocationId: storage, condition: 'ready' });
    expect(same.status).toBe(409);
    expect(same.body.message).toBe(ASSIGNMENT_MESSAGES.sameChair);

    await prisma.patient.update({ where: { id: patient.id }, data: { active: false, presence: 'left' } });
    const left = await physio.post(`/patients/${patient.id}/replace-chair`, { wheelchairId: (await freeChair(0)).id, storageLocationId: storage, condition: 'ready' });
    expect(left.status).toBe(409);
    expect(left.body.message).toBe(ASSIGNMENT_MESSAGES.patientLeft);

    // Still the old chair, still assigned.
    expect((await chairDetail(oldChair.id)).currentAssignment?.patientId).toBe(patient.id);

    const none = await newPatient();
    const noChair = await physio.post(`/patients/${none.id}/replace-chair`, { wheelchairId: (await freeChair(0)).id, storageLocationId: storage, condition: 'ready' });
    expect(noChair.status).toBe(409);
    expect(noChair.body.message).toBe(ASSIGNMENT_MESSAGES.patientNoChair);
  });
});

describe('database rule', () => {
  it('end note / return answer only on an ended assignment (CHECK)', async () => {
    const chair = await freeChair();
    const patient = await newPatient();
    await expect(
      prisma.assignment.create({ data: { wheelchairId: chair.id, patientId: patient.id, startedAt: new Date(), endNote: 'x' } }),
    ).rejects.toThrow();
  });
});

describe('POST /assignments/transfer (assignment board)', () => {
  async function withChair(skip: number) {
    const chair = await freeChair(skip);
    const patient = await newPatient();
    expect((await physio.post('/assignments', { wheelchairId: chair.id, patientId: patient.id })).status).toBe(200);
    return { chair, patient };
  }

  it('moves a chair to a patient without a chair: the first one is left without a chair', async () => {
    const { chair, patient: from } = await withChair(0);
    const to = await newPatient();
    const res = await physio.post('/assignments/transfer', { wheelchairId: chair.id, toPatientId: to.id, note: 'מתאים יותר' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ patientId: to.id, wheelchairId: chair.id, returned: null, firstChair: true, fromPatient: { id: from.id } });

    const detail = await chairDetail(chair.id);
    expect(detail.currentAssignment).toMatchObject({ patientId: to.id, startNote: 'מתאים יותר' });
    expect(detail.locationHistory[0]).toMatchObject({ reason: ASSIGNMENT_MOVE_REASONS.transferred, fromLocationName: 'ספיר', toLocationName: 'ספיר' });
    expect((await patientDetail(from.id)).currentChair).toBeNull();
    expect((await patientDetail(from.id)).assignments[0]).toMatchObject({ endNote: 'מתאים יותר', endCondition: null });
    expect(await prisma.auditLog.count({ where: { action: 'assignment.transferred', entityId: chair.id } })).toBe(1);
  });

  it('to a patient who has a chair: a replacement – their old chair goes to storage (fields required)', async () => {
    const { chair } = await withChair(0);
    const { chair: old, patient: to } = await withChair(1);
    const missing = await physio.post('/assignments/transfer', { wheelchairId: chair.id, toPatientId: to.id });
    expect(missing.status).toBe(400);
    expect(missing.body.message).toBe(ASSIGNMENT_MESSAGES.oldChairFieldsMissing);
    expect((await chairDetail(chair.id)).currentAssignment?.patientId).not.toBe(to.id);

    const res = await physio.post('/assignments/transfer', {
      wheelchairId: chair.id,
      toPatientId: to.id,
      storageLocationId: await locationId('מחסן מבואה'),
      condition: 'in_repair',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ firstChair: false, returned: { wheelchairId: old.id, storageName: 'מחסן מבואה', condition: 'in_repair' } });
    expect((await chairDetail(old.id)).status).toBe('in_repair');
    expect((await chairDetail(old.id)).location?.name).toBe('מחסן מבואה');
    expect((await patientDetail(to.id)).currentChair?.id).toBe(chair.id);
  });

  it('refuses: the same patient, a target who left, a chair in repair or not assigned', async () => {
    const { chair, patient: from } = await withChair(0);
    const same = await physio.post('/assignments/transfer', { wheelchairId: chair.id, toPatientId: from.id });
    expect(same.status).toBe(409);
    expect(same.body.message).toBe(ASSIGNMENT_MESSAGES.samePatient);

    const left = await newPatient(false);
    const toLeft = await physio.post('/assignments/transfer', { wheelchairId: chair.id, toPatientId: left.id });
    expect(toLeft.status).toBe(409);
    expect(toLeft.body.message).toBe(ASSIGNMENT_MESSAGES.patientLeft);

    await prisma.wheelchair.update({ where: { id: chair.id }, data: { condition: 'in_repair' } });
    const repair = await physio.post('/assignments/transfer', { wheelchairId: chair.id, toPatientId: (await newPatient()).id });
    expect(repair.status).toBe(409);
    expect(repair.body.message).toBe(ASSIGNMENT_MESSAGES.chairInRepair);

    const free = await freeChair(0);
    const notAssigned = await physio.post('/assignments/transfer', { wheelchairId: free.id, toPatientId: (await newPatient()).id });
    expect(notAssigned.status).toBe(409);
    expect(notAssigned.body.message).toBe(ASSIGNMENT_MESSAGES.chairNotAssigned);
    // Still with the first patient.
    expect((await chairDetail(chair.id)).currentAssignment?.patientId).toBe(from.id);
  });
});
