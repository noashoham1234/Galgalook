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

describe('database rule', () => {
  it('end note / return answer only on an ended assignment (CHECK)', async () => {
    const chair = await freeChair();
    const patient = await newPatient();
    await expect(
      prisma.assignment.create({ data: { wheelchairId: chair.id, patientId: patient.id, startedAt: new Date(), endNote: 'x' } }),
    ).rejects.toThrow();
  });
});

describe('POST /assignments/chain (the transfer chain)', () => {
  /** A patient with a free chair assigned through the API. */
  async function withChair(skip: number) {
    const patient = await newPatient();
    const chair = await freeChair(skip);
    expect((await physio.post('/assignments', { wheelchairId: chair.id, patientId: patient.id })).status).toBe(200);
    return { patient, chair };
  }
  const storage = () => locationId('מחסן מבואה');

  it('a free chair to a patient without one (like "שיוך"), and a replacement – the old chair goes to storage', async () => {
    const p = await newPatient();
    const chair = await freeChair(0);
    const res = await physio.post('/assignments/chain', { links: [{ patientId: p.id, wheelchairId: chair.id }], note: 'שרשרת' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ steps: [{ patientId: p.id, wheelchairId: chair.id, fromPatient: null, previousAssetCode: null, firstChair: true }], waiting: null, returned: null });

    // Replacement: the old chair needs a storage room + condition, then goes back.
    const other = await freeChair(0);
    const missing = await physio.post('/assignments/chain', { links: [{ patientId: p.id, wheelchairId: other.id }] });
    expect(missing.status).toBe(400);
    expect(missing.body.message).toBe(ASSIGNMENT_MESSAGES.oldChairFieldsMissing);
    const same = await physio.post('/assignments/chain', { links: [{ patientId: p.id, wheelchairId: chair.id }], oldChair: { storageLocationId: await storage(), condition: 'ready' } });
    expect(same.status).toBe(409);
    const replaced = await physio.post('/assignments/chain', {
      links: [{ patientId: p.id, wheelchairId: other.id }],
      oldChair: { storageLocationId: await storage(), condition: 'in_repair' },
      note: 'הבלם רופף',
    });
    expect(replaced.status, JSON.stringify(replaced.body)).toBe(200);
    expect(replaced.body.returned).toMatchObject({ wheelchairId: chair.id, storageName: 'מחסן מבואה', condition: 'in_repair' });
    expect(replaced.body.steps[0]).toMatchObject({ previousAssetCode: replaced.body.returned.assetCode, firstChair: false });
    const oldDetail = await chairDetail(chair.id);
    expect(oldDetail.status).toBe('in_repair');
    expect(oldDetail.location?.name).toBe('מחסן מבואה');
  });

  it('a chain of three: A takes B\'s chair, B takes C\'s, C gets a free one – all together, history and one audit', async () => {
    const a = await newPatient();
    const b = await withChair(0);
    const c = await withChair(0);
    const free = await freeChair(0);
    const res = await physio.post('/assignments/chain', {
      links: [
        { patientId: a.id, wheelchairId: b.chair.id },
        { patientId: b.patient.id, wheelchairId: c.chair.id },
        { patientId: c.patient.id, wheelchairId: free.id },
      ],
      note: 'סידור מחדש',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.waiting).toBeNull();
    expect(res.body.steps.map((s: { fromPatient: { id: string } | null }) => s.fromPatient?.id ?? null)).toEqual([b.patient.id, c.patient.id, null]);
    expect((await patientDetail(a.id)).currentChair?.id).toBe(b.chair.id);
    expect((await patientDetail(b.patient.id)).currentChair?.id).toBe(c.chair.id);
    expect((await patientDetail(c.patient.id)).currentChair?.id).toBe(free.id);
    // The chair that went between patients: one movement "העברת כיסא בין מטופלים"; each patient keeps the history.
    const moved = await chairDetail(b.chair.id);
    expect(moved.locationHistory[0]).toMatchObject({ reason: ASSIGNMENT_MOVE_REASONS.transferred });
    expect(moved.assignmentHistory.map((h) => h.patientId)).toEqual([a.id, b.patient.id]);
    const audit = await prisma.auditLog.findMany({ where: { action: 'assignment.chain' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]!.after).toMatchObject({ waitingPatientId: null, note: 'סידור מחדש' });
  });

  it('stopping in the middle: the last holder is left without a chair ("ממתין/ה לכיסא") until they get one or it is cleared', async () => {
    const a = await newPatient();
    const b = await withChair(0);
    const res = await physio.post('/assignments/chain', { links: [{ patientId: a.id, wheelchairId: b.chair.id }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.waiting).toMatchObject({ id: b.patient.id, assetCode: res.body.steps[0].assetCode });
    const waiting = (await patientDetail(b.patient.id)) as PatientDetail;
    expect(waiting.currentChair).toBeNull();
    expect(waiting.waitingSince).not.toBeNull();

    // Getting a chair ends the waiting.
    expect((await physio.post('/assignments', { wheelchairId: (await freeChair(0)).id, patientId: b.patient.id })).status).toBe(200);
    expect((await patientDetail(b.patient.id)).waitingSince).toBeNull();

    // Or "לא צריך/ה כיסא".
    const c = await withChair(0);
    await physio.post('/assignments/chain', { links: [{ patientId: (await newPatient()).id, wheelchairId: c.chair.id }] }).expect(200);
    expect((await physio.post(`/patients/${c.patient.id}/waiting/clear`, {})).status).toBe(200);
    expect((await patientDetail(c.patient.id)).waitingSince).toBeNull();
    expect((await physio.post(`/patients/${c.patient.id}/waiting/clear`, {})).status).toBe(409);
    expect(await prisma.auditLog.count({ where: { action: 'patient.waiting_cleared' } })).toBe(1);
  });

  it('"one door": the old chair goes to another patient without a chair (oldChairTo) – together, waiting cleared', async () => {
    const { patient: p0, chair: old } = await withChair(0);
    const fresh = await freeChair(0);
    const x = await newPatient();
    await prisma.patient.update({ where: { id: x.id }, data: { waitingSince: new Date() } });
    const res = await physio.post('/assignments/chain', { links: [{ patientId: p0.id, wheelchairId: fresh.id }], oldChairTo: x.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.returned).toBeNull();
    expect(res.body.steps.map((s: { patientId: string; fromPatient: { id: string } | null }) => [s.patientId, s.fromPatient?.id ?? null])).toEqual([
      [p0.id, null],
      [x.id, p0.id],
    ]);
    expect((await chairDetail(old.id)).currentAssignment?.patientId).toBe(x.id);
    expect((await chairDetail(fresh.id)).currentAssignment?.patientId).toBe(p0.id);
    expect((await prisma.patient.findUniqueOrThrow({ where: { id: x.id } })).waitingSince).toBeNull();

    // Refused: a receiver who has a chair; together with a return to storage.
    const { patient: p1 } = await withChair(0);
    const { patient: busy } = await withChair(0);
    const another = await freeChair(0);
    expect((await physio.post('/assignments/chain', { links: [{ patientId: p1.id, wheelchairId: another.id }], oldChairTo: busy.id })).status).toBe(409);
    expect(
      (await physio.post('/assignments/chain', { links: [{ patientId: p1.id, wheelchairId: another.id }], oldChairTo: x.id, oldChair: { storageLocationId: await storage(), condition: 'ready' } })).status,
    ).toBe(409);
  });

  it('a swap: the first patient\'s old chair goes to the next one', async () => {
    const a = await withChair(0);
    const b = await withChair(0);
    const res = await physio.post('/assignments/chain', {
      links: [
        { patientId: a.patient.id, wheelchairId: b.chair.id },
        { patientId: b.patient.id, wheelchairId: a.chair.id },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ waiting: null, returned: null });
    expect((await patientDetail(a.patient.id)).currentChair?.id).toBe(b.chair.id);
    expect((await patientDetail(b.patient.id)).currentChair?.id).toBe(a.chair.id);
  });

  it('refuses (nothing changes): a broken chain, a repeat, a chair in repair, a patient who left', async () => {
    const a = await newPatient();
    const b = await withChair(0);
    const c = await withChair(0);
    const free = await freeChair(0);
    // B's chair, but the next link is not B.
    const broken = await physio.post('/assignments/chain', {
      links: [
        { patientId: a.id, wheelchairId: b.chair.id },
        { patientId: c.patient.id, wheelchairId: free.id },
      ],
    });
    expect(broken.status).toBe(409);
    expect(broken.body.message).toBe(ASSIGNMENT_MESSAGES.chainChanged);
    // A free chair in the middle of a chain.
    const middle = await physio.post('/assignments/chain', {
      links: [
        { patientId: a.id, wheelchairId: free.id },
        { patientId: b.patient.id, wheelchairId: c.chair.id },
      ],
    });
    expect(middle.status).toBe(409);
    const repeat = await physio.post('/assignments/chain', {
      links: [
        { patientId: a.id, wheelchairId: b.chair.id },
        { patientId: a.id, wheelchairId: free.id },
      ],
    });
    expect(repeat.body.message).toBe(ASSIGNMENT_MESSAGES.chainRepeat);
    await prisma.wheelchair.update({ where: { id: c.chair.id }, data: { condition: 'in_repair' } });
    const repair = await physio.post('/assignments/chain', { links: [{ patientId: a.id, wheelchairId: c.chair.id }] });
    expect(repair.body.message).toBe(ASSIGNMENT_MESSAGES.chairInRepair);
    const left = await newPatient(false);
    const toLeft = await physio.post('/assignments/chain', { links: [{ patientId: left.id, wheelchairId: free.id }] });
    expect(toLeft.body.message).toBe(ASSIGNMENT_MESSAGES.patientLeft);
    // Nothing moved.
    expect((await patientDetail(b.patient.id)).currentChair?.id).toBe(b.chair.id);
    expect((await patientDetail(a.id)).currentChair).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: 'assignment.chain' } })).toBe(0);
  });
});
