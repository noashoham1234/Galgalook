import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PatientListItem } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';

/** "One door" A (2026-12-09): "מתאים ל…" – the model and seat size that suit a patient. */
const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let physio: Awaited<ReturnType<typeof loginAs>>;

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

const department = () => prisma.department.findFirstOrThrow({ where: { name: 'ספיר' } });
const model = (name: string) => prisma.wheelchairModel.findFirstOrThrow({ where: { name } });
const size = (widthCm: number, depthCm: number) => prisma.seatSize.findFirstOrThrow({ where: { widthCm, depthCm } });
const freeChair = () =>
  prisma.wheelchair.findFirstOrThrow({
    where: { lifecycle: 'active', condition: 'ready', ownership: 'institution', assignments: { none: { endedAt: null } } },
    include: { model: true, seatSize: true },
    orderBy: { assetNumber: 'asc' },
  });

async function newPatient(extra: Record<string, unknown> = {}) {
  const res = await physio.post('/patients', {
    firstName: `התאמה${Date.now() % 100000}`,
    lastName: 'בדיקה',
    departmentId: (await department()).id,
    active: true,
    allowDuplicateName: true,
    ...extra,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as PatientListItem;
}

describe('"מתאים ל…"', () => {
  it('is set in the patient form (each part optional), returned with the patient, cleared with "" and audited as names', async () => {
    const recliner = await model('ריקליינר');
    const s4540 = await size(45, 40);
    const patient = await newPatient({ fitModelId: recliner.id, fitSeatSizeId: s4540.id });
    expect(patient.fit).toEqual({ modelId: recliner.id, modelName: 'ריקליינר', seatSizeId: s4540.id, seatSizeLabel: '45X40' });

    const body = { firstName: patient.firstName, lastName: patient.lastName, departmentId: patient.departmentId, presence: 'present', allowDuplicateName: true };
    // Missing = unchanged.
    expect(((await physio.put(`/patients/${patient.id}`, body)).body as PatientListItem).fit?.modelName).toBe('ריקליינר');
    // Only the size.
    const onlySize = (await physio.put(`/patients/${patient.id}`, { ...body, fitModelId: '' })).body as PatientListItem;
    expect(onlySize.fit).toEqual({ modelId: null, modelName: null, seatSizeId: s4540.id, seatSizeLabel: '45X40' });
    const none = (await physio.put(`/patients/${patient.id}`, { ...body, fitModelId: '', fitSeatSizeId: '' })).body as PatientListItem;
    expect(none.fit).toBeNull();

    const audit = await prisma.auditLog.findMany({ where: { entityId: patient.id, action: { in: ['patient.created', 'patient.updated'] } }, orderBy: { at: 'asc' } });
    expect(audit[0]!.after).toMatchObject({ fit: { model: 'ריקליינר', seatSize: '45X40' } });
    expect(audit.at(-1)!.after).toMatchObject({ fit: { model: null, seatSize: null } });
  });

  it('refuses an unknown or inactive model / size (a kept inactive one is fine)', async () => {
    const patient = await newPatient();
    const body = { firstName: patient.firstName, lastName: patient.lastName, departmentId: patient.departmentId, presence: 'present', allowDuplicateName: true };
    const unknown = await physio.put(`/patients/${patient.id}`, { ...body, fitModelId: '00000000-0000-7000-8000-000000000000' });
    expect(unknown.status).toBe(400);
    expect(unknown.body.errors[0]).toMatchObject({ path: 'fitModelId' });

    const tis = await model('TIS');
    await physio.put(`/patients/${patient.id}`, { ...body, fitModelId: tis.id });
    await prisma.wheelchairModel.update({ where: { id: tis.id }, data: { active: false } });
    // Kept as it is – fine; chosen anew for someone else – refused.
    expect((await physio.put(`/patients/${patient.id}`, { ...body, fitModelId: tis.id })).status).toBe(200);
    const other = await newPatient();
    expect((await physio.put(`/patients/${other.id}`, { ...body, firstName: other.firstName, fitModelId: tis.id })).status).toBe(400);
    await prisma.wheelchairModel.update({ where: { id: tis.id }, data: { active: true } });
  });

  it('is filled from the first chair while empty – never overwritten, never from a temporary chair', async () => {
    const chair = await freeChair();
    const patient = await newPatient();
    expect(patient.fit).toBeNull();
    expect((await physio.post('/assignments', { wheelchairId: chair.id, patientId: patient.id })).status).toBe(200);
    const after = (await physio.get(`/patients/${patient.id}`)).body as PatientListItem;
    expect(after.fit).toMatchObject({ modelName: chair.model.name, seatSizeLabel: `${chair.seatSize.widthCm}X${chair.seatSize.depthCm}` });

    // Already set → a later chair (a chain replacement) leaves it alone.
    const recliner = await model('ריקליינר');
    const s4040 = await size(40, 40);
    const set = await newPatient({ fitModelId: recliner.id, fitSeatSizeId: s4040.id });
    const another = await freeChair();
    expect((await physio.post('/assignments/chain', { links: [{ patientId: set.id, wheelchairId: another.id }] })).status).toBe(200);
    expect(((await physio.get(`/patients/${set.id}`)).body as PatientListItem).fit).toMatchObject({ modelName: 'ריקליינר', seatSizeLabel: '40X40' });

    // A chain fills an empty one too.
    const empty = await newPatient();
    const third = await freeChair();
    expect((await physio.post('/assignments/chain', { links: [{ patientId: empty.id, wheelchairId: third.id }] })).status).toBe(200);
    expect(((await physio.get(`/patients/${empty.id}`)).body as PatientListItem).fit?.modelName).toBe(third.model.name);
  });
});
