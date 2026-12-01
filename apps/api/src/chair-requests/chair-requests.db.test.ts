import type { NestExpressApplication } from '@nestjs/platform-express';
import { REQUEST_MESSAGES, type AppNotification, type ChairRequestView, type NotificationsResponse } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let physio: Awaited<ReturnType<typeof loginAs>>;
let otherPhysio: Awaited<ReturnType<typeof loginAs>>;
let manager: Awaited<ReturnType<typeof loginAs>>;
let board: Awaited<ReturnType<typeof loginAs>>;
let counter = 0;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  await seedDemoData(prisma);
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
  otherPhysio = await loginAs(app, prisma, 'physio two', 'physiotherapist');
  manager = await loginAs(app, prisma, 'manager', 'physio_manager');
  board = await loginAs(app, prisma, 'board', 'management');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

async function newPatient(active = true) {
  const department = await prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } });
  return prisma.patient.create({ data: { firstName: `בקשה ${++counter}`, lastName: 'המתנה', departmentId: department.id, active } });
}
const catalog = async () => ({
  model: await prisma.wheelchairModel.findUniqueOrThrow({ where: { name: 'TIS' } }),
  size: await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 45, depthCm: 45 } }),
});
const bell = async (agent: typeof physio) => (await agent.get('/notifications')).body as NotificationsResponse;
const ofKind = (r: NotificationsResponse, kind: AppNotification['kind']) => r.items.filter((n) => n.kind === kind);

async function request(agent: typeof physio, patientId: string, urgent = false) {
  const { model, size } = await catalog();
  const res = await agent.post('/chair-requests', { patientId, modelId: model.id, seatSizeId: size.id, urgent, note: 'צריך משענת גבוהה' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as ChairRequestView;
}

describe('chair requests (waiting list)', () => {
  it('who sees what: a physiotherapist only their own; manager and management all, urgent first then oldest', async () => {
    const a = await request(physio, (await newPatient()).id);
    const b = await request(otherPhysio, (await newPatient()).id, true);
    const c = await request(physio, (await newPatient()).id);
    expect(((await physio.get('/chair-requests')).body as ChairRequestView[]).map((r) => r.id)).toEqual([a.id, c.id]);
    expect(((await manager.get('/chair-requests')).body as ChairRequestView[]).map((r) => r.id)).toEqual([b.id, a.id, c.id]);
    expect(((await board.get('/chair-requests')).body as ChairRequestView[]).length).toBe(3);
    expect(a).toMatchObject({ status: 'open', modelName: 'TIS', seatSizeLabel: '45X45', urgent: false, note: 'צריך משענת גבוהה', requestedBy: { fullName: 'physio' } });
  });

  it('dashboard (4e): active requests + urgent count – a physiotherapist counts only their own', async () => {
    await request(physio, (await newPatient()).id, true);
    await request(otherPhysio, (await newPatient()).id);
    const cancelled = await request(otherPhysio, (await newPatient()).id, true);
    await otherPhysio.post(`/chair-requests/${cancelled.id}/status`, { status: 'cancelled' });
    expect((await manager.get('/dashboard')).body).toMatchObject({ openRequests: 2, urgentRequests: 1 });
    expect((await board.get('/dashboard')).body).toMatchObject({ openRequests: 2, urgentRequests: 1 });
    expect((await physio.get('/dashboard')).body).toMatchObject({ openRequests: 1, urgentRequests: 1 });
    expect((await otherPhysio.get('/dashboard')).body).toMatchObject({ openRequests: 1, urgentRequests: 0 });
  });

  it('refuses: a patient who left, a second active request, management', async () => {
    const left = await newPatient(false);
    const { model, size } = await catalog();
    const res = await physio.post('/chair-requests', { patientId: left.id, modelId: model.id, seatSizeId: size.id });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe(REQUEST_MESSAGES.patientLeft);
    const p = await newPatient();
    await request(physio, p.id);
    const again = await physio.post('/chair-requests', { patientId: p.id, modelId: model.id, seatSizeId: size.id });
    expect(again.status).toBe(409);
    expect(again.body.message).toBe(REQUEST_MESSAGES.alreadyActive);
    expect((await board.post('/chair-requests', { patientId: p.id, modelId: model.id, seatSizeId: size.id })).status).toBe(403);
  });

  it('statuses: the manager marks "הוזמן" → "התקבל" (requester notified each time); the requester may only cancel', async () => {
    const r = await request(physio, (await newPatient()).id);
    expect((await physio.post(`/chair-requests/${r.id}/status`, { status: 'ordered' })).status).toBe(403);
    // Another physiotherapist does not even see it.
    expect((await otherPhysio.post(`/chair-requests/${r.id}/status`, { status: 'cancelled' })).status).toBe(404);

    expect((await manager.post(`/chair-requests/${r.id}/status`, { status: 'ordered' })).body).toMatchObject({ status: 'ordered', statusChangedBy: 'manager' });
    expect((await manager.post(`/chair-requests/${r.id}/status`, { status: 'received' })).body.status).toBe('received');
    const changed = ofKind(await bell(physio), 'chair_request_status');
    expect(changed.map((n) => n.requestStatus)).toEqual(['received', 'ordered']);
    expect(changed[0]).toMatchObject({ subject: { fullName: 'manager' }, request: { modelName: 'TIS', seatSizeLabel: '45X45' } });
    // Received is final.
    const late = await manager.post(`/chair-requests/${r.id}/status`, { status: 'cancelled' });
    expect(late.status).toBe(409);
    expect(late.body.message).toBe(REQUEST_MESSAGES.badTransition);

    // The requester cancels their own: no notification to themselves.
    const own = await request(physio, (await newPatient()).id);
    expect((await physio.post(`/chair-requests/${own.id}/status`, { status: 'cancelled' })).body.status).toBe('cancelled');
    expect(ofKind(await bell(physio), 'chair_request_status').length).toBe(2);
    expect(await prisma.auditLog.count({ where: { action: { startsWith: 'chair_request.' } } })).toBeGreaterThanOrEqual(5);
  });

  it('"כיסא מתאים התפנה": a matching chair returned fine notifies the requester and every manager – never assigned', async () => {
    const { model, size } = await catalog();
    const waiting = await newPatient();
    const r = await request(physio, waiting.id, true);
    // A matching chair is assigned to someone else, then comes back fine.
    const holder = await newPatient();
    const storage = await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } });
    const chair = await prisma.wheelchair.create({ data: { modelId: model.id, seatSizeId: size.id, storageLocationId: storage.id } });
    expect((await physio.post('/assignments', { wheelchairId: chair.id, patientId: holder.id })).status).toBe(200);
    expect(ofKind(await bell(physio), 'matching_chair')).toHaveLength(0);
    expect((await physio.post(`/wheelchairs/${chair.id}/return`, { storageLocationId: storage.id, condition: 'ready' })).status).toBe(200);

    const [mine] = ofKind(await bell(physio), 'matching_chair');
    expect(mine).toMatchObject({ request: { id: r.id, urgent: true }, chair: { id: chair.id, locationName: 'מחסן מבואה', stillAvailable: true } });
    expect(ofKind(await bell(manager), 'matching_chair')).toHaveLength(1);
    expect(ofKind(await bell(otherPhysio), 'matching_chair')).toHaveLength(0);
    expect((await prisma.wheelchair.findUniqueOrThrow({ where: { id: chair.id }, include: { assignments: { where: { endedAt: null } } } })).assignments).toHaveLength(0);
    expect(((await manager.get('/chair-requests')).body as ChairRequestView[])[0]!.matchingAvailable).toBeGreaterThan(0);

    // Assigned to the waiting patient with "התקבל": the request is received, the bell says the chair is no longer available.
    const assign = await physio.post('/assignments', { wheelchairId: chair.id, patientId: waiting.id, receiveRequestId: r.id });
    expect(assign.status).toBe(200);
    expect(((await physio.get('/chair-requests?status=all')).body as ChairRequestView[]).find((x) => x.id === r.id)?.status).toBe('received');
    expect(ofKind(await bell(manager), 'matching_chair')[0]!.chair?.stillAvailable).toBe(false);
  });

  it('a finished repair and a new chair also notify; a non-matching size does not', async () => {
    const { model, size } = await catalog();
    await request(physio, (await newPatient()).id);
    const storage = await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } });
    const other = await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 40 } });
    const body = (seatSizeId: string) => ({
      modelId: model.id, seatSizeId, condition: 'ready', storageLocationId: storage.id,
      manufacturer: '', serialNumber: '', acquisitionDate: '', footrestType: '', armrestType: '', accessoryIds: [], notes: '',
    });
    expect((await physio.post('/wheelchairs', body(other.id))).status).toBe(201);
    expect(ofKind(await bell(physio), 'matching_chair')).toHaveLength(0);
    const created = await physio.post('/wheelchairs', body(size.id));
    expect(ofKind(await bell(physio), 'matching_chair')).toHaveLength(1);

    await physio.post(`/wheelchairs/${created.body.id}/repairs`, { note: 'בדיקה' });
    await physio.post(`/wheelchairs/${created.body.id}/repairs/close`, {});
    expect(ofKind(await bell(physio), 'matching_chair')).toHaveLength(2);
  });

  it('one chair → ONE notification per person, about their most urgent / oldest matching request', async () => {
    const { model, size } = await catalog();
    await request(physio, (await newPatient()).id);
    const urgent = await request(physio, (await newPatient()).id, true);
    const storage = await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } });
    const res = await physio.post('/wheelchairs', {
      modelId: model.id, seatSizeId: size.id, condition: 'ready', storageLocationId: storage.id,
      manufacturer: '', serialNumber: '', acquisitionDate: '', footrestType: '', armrestType: '', accessoryIds: [], notes: '',
    });
    expect(res.status).toBe(201);
    const mine = ofKind(await bell(physio), 'matching_chair');
    expect(mine).toHaveLength(1);
    expect(mine[0]!.request?.id).toBe(urgent.id);
    expect(ofKind(await bell(manager), 'matching_chair')).toHaveLength(1);
  });

  it('read notifications older than 30 days are no longer listed (kept in the database)', async () => {
    const r = await request(physio, (await newPatient()).id);
    await manager.post(`/chair-requests/${r.id}/status`, { status: 'ordered' });
    const old = new Date(Date.now() - 31 * 86_400_000);
    await prisma.notification.updateMany({ where: { kind: 'chair_request_status' }, data: { readAt: old } });
    expect(ofKind(await bell(physio), 'chair_request_status')).toHaveLength(0);
    expect(await prisma.notification.count({ where: { kind: 'chair_request_status' } })).toBe(1);
  });

  it('the active request of a patient for the chair picker (model + size only)', async () => {
    const p = await newPatient();
    expect((await physio.get(`/patients/${p.id}/active-request`)).body).toEqual({});
    const r = await request(otherPhysio, p.id);
    expect((await physio.get(`/patients/${p.id}/active-request`)).body).toMatchObject({ id: r.id, modelName: 'TIS', seatSizeLabel: '45X45' });
    expect((await board.get(`/patients/${p.id}/active-request`)).status).toBe(403);
  });
});
