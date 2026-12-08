import type { NestExpressApplication } from '@nestjs/platform-express';
import { compareSeatSizes, QR_NOT_FOUND_MESSAGE, type WheelchairListItem } from '@galgalook/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let manager: Awaited<ReturnType<typeof loginAs>>;
let physio: Awaited<ReturnType<typeof loginAs>>;
let board: Awaited<ReturnType<typeof loginAs>>;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  await seedDemoData(prisma);
  manager = await loginAs(app, prisma, 'manager', 'physio_manager');
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
  board = await loginAs(app, prisma, 'board', 'management');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const all = async (query = '') => (await physio.get(`/wheelchairs?pageSize=100${query}`)).body.items as WheelchairListItem[];
const locationId = async (name: string) => (await prisma.location.findUniqueOrThrow({ where: { name } })).id;

async function newChairBody() {
  const model = await prisma.wheelchairModel.findUniqueOrThrow({ where: { name: 'TIS' } });
  const size = await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 51, depthCm: 40 } });
  return {
    modelId: model.id,
    seatSizeId: size.id,
    condition: 'ready',
    storageLocationId: await locationId('מחסן מבואה'),
    manufacturer: '',
    serialNumber: '',
    acquisitionDate: '',
    footrestType: '',
    armrestType: '',
    accessoryIds: [],
    notes: '',
  };
}

describe('GET /wheelchairs (list) – the same behavior as the demo screens', () => {
  it('pages through 42 chairs, 12 per page by default', async () => {
    const first = await board.get('/wheelchairs');
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ total: 42, page: 1, pageSize: 12 });
    expect(first.body.items[0].assetCode).toBe('WC-1');
    expect((await board.get('/wheelchairs?page=4')).body.items).toHaveLength(6);
  });

  it('number search: every chair whose number contains the digits, exact match first, also when sorting the other way', async () => {
    for (const q of ['5', '0005', 'WC-5', 'wc5']) {
      expect((await all(`&q=${q}`)).map((i) => i.assetCode)).toEqual(['WC-5', 'WC-15', 'WC-25', 'WC-35']);
    }
    expect((await all('&q=7&dir=desc')).map((i) => i.assetCode)).toEqual(['WC-7', 'WC-37', 'WC-27', 'WC-17']);
    // The exact match is first on page 1 and not repeated on page 2.
    const p1 = await physio.get('/wheelchairs?q=1&pageSize=5&dir=desc');
    const p2 = await physio.get('/wheelchairs?q=1&pageSize=5&dir=desc&page=2');
    expect(p1.body.items[0].assetCode).toBe('WC-1');
    const codes = [...p1.body.items, ...p2.body.items].map((i: WheelchairListItem) => i.assetCode);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('text search finds the model name', async () => {
    const items = await all(`&q=${encodeURIComponent('כורסא')}`);
    expect(items.length).toBeGreaterThan(1);
    expect(items.every((i) => i.modelName.includes('כורסא'))).toBe(true);
  });

  it('filters by derived status (assigned + in repair counts as in repair)', async () => {
    const repair = await all('&status=in_repair');
    expect(repair.length).toBeGreaterThan(0);
    expect(repair.every((i) => i.status === 'in_repair')).toBe(true);
    expect(repair.some((i) => i.patient !== null)).toBe(true);
    const free = await all('&status=available');
    expect(free.every((i) => i.status === 'available' && i.patient === null && i.location?.type === 'storage')).toBe(true);
  });

  it('location: a department lists the chairs of its patients; a storage room its unassigned chairs', async () => {
    const ward = await all(`&location=${await locationId('ספיר')}`);
    expect(ward.length).toBeGreaterThan(0);
    expect(ward.every((i) => i.patient?.departmentName === 'ספיר' && i.location?.name === 'ספיר')).toBe(true);
    const store = await all(`&location=${await locationId('מחסן מבואה')}`);
    expect(store.every((i) => i.patient === null && i.lifecycle === 'active' && i.location?.name === 'מחסן מבואה')).toBe(true);
    expect(await all('&location=not-a-uuid')).toEqual([]);
  });

  it('sorts by seat size, and filters by several sizes', async () => {
    const sizes = (await all('&sort=seatSize')).map((i) => {
      const [w, d] = i.seatSizeLabel.split('X').map(Number);
      return { widthCm: w!, depthCm: d! };
    });
    expect(sizes).toEqual([...sizes].sort(compareSeatSizes));
    const ids = (await prisma.seatSize.findMany({ where: { widthCm: 45 } })).map((s) => s.id);
    const items = await all(ids.map((id) => `&size=${id}`).join(''));
    expect(items.every((i) => i.seatSizeLabel.startsWith('45X'))).toBe(true);
  });
});

describe('the chair list screen (2026-12-02): newest first, no retired chairs except the exact code match', () => {
  it('active=1 hides retired chairs; searching a retired chair by its code still finds it first', async () => {
    const list = await all('&active=1&dir=desc');
    expect(list.some((c) => c.lifecycle === 'retired')).toBe(false);
    const numbers = list.map((c) => Number(c.assetCode.slice(3)));
    expect(numbers).toEqual([...numbers].sort((x, y) => y - x));
    const found = (await physio.get('/wheelchairs?q=14&active=1&dir=desc')).body;
    expect(found.items[0]).toMatchObject({ assetCode: 'WC-14', lifecycle: 'retired' });
    expect(found.items.slice(1).some((c: WheelchairListItem) => c.lifecycle === 'retired')).toBe(false);
    expect(found.total).toBe(found.items.length);
  });
});

describe('GET /wheelchairs/:id, /catalogs, /dashboard', () => {
  it('returns the chair page data with derived status, location and history', async () => {
    const chair = await prisma.wheelchair.findUniqueOrThrow({ where: { assetNumber: 5 } });
    const res = await board.get(`/wheelchairs/${chair.id}`);
    expect(res.status).toBe(200);
    expect(res.body.wheelchair.assetCode).toBe('WC-5');
    expect(res.body.status).toBe('in_repair');
    expect(res.body.currentAssignment).not.toBeNull();
    expect(res.body.location.type).toBe('department');
    expect(res.body.locationHistory.length).toBeGreaterThan(0);
    expect((await board.get('/wheelchairs/not-a-uuid')).status).toBe(404);
    expect((await board.get('/wheelchairs/0198c0de-0000-7000-8000-000000000000')).body.message).toBe('הכיסא לא נמצא.');
  });

  it('catalogs: models in order, sizes from small to large, 13 locations', async () => {
    const { body } = await physio.get('/catalogs');
    expect(body.models.map((m: { name: string }) => m.name)).toEqual(['ריקליינר', 'כס״ג רגיל', 'TIS', 'כורסא גריאטרית מרופדת', 'כורסת דיאליזה', 'כיסא ממונע', 'כיסא קל משקל']);
    expect(body.seatSizes.map((s: { widthCm: number; depthCm: number }) => `${s.widthCm}X${s.depthCm}`)).toEqual(['40X40', '45X40', '45X45', '51X40', '55X40', '60X45']);
    expect(body.locations).toHaveLength(13);
  });

  it('dashboard counts reconcile with the chairs', async () => {
    const { body } = await board.get('/dashboard');
    expect(Object.values(body.byStatus as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(42);
    expect(body.totalOperational).toBe(body.byStatus.available + body.byStatus.assigned);
    const placed = [...body.byDepartment, ...body.byStorage].reduce((s: number, l: { chairs: number }) => s + l.chairs, 0);
    expect(placed).toBe(42 - body.byStatus.retired);
    expect(body.inRepairAssigned).toBeGreaterThan(0);
    expect(body.recentMoves.length).toBeGreaterThan(0);
    // 2026-12-07: free stock = the available chairs; free chairs per storage room; patients per department.
    const free = (body.freeStock as Array<{ count: number }>).reduce((s, c) => s + c.count, 0);
    expect(free).toBe(body.byStatus.available);
    expect((body.byStorage as Array<{ available: number }>).reduce((s, l) => s + l.available, 0)).toBe(body.byStatus.available);
    const present = await prisma.patient.count({ where: { presence: 'present' } });
    expect((body.byDepartment as Array<{ patients: number }>).reduce((s, l) => s + l.patients, 0)).toBe(present);
    expect(body.seatSizes.map((z: { label: string }) => z.label)).toContain('60X45');
  });

  it('dashboard (2026-12-07): repair time, chairs in repair over 14 days, patients waiting per department', async () => {
    const chairs = await prisma.wheelchair.findMany({ where: { lifecycle: 'active', condition: 'ready', ownership: 'institution', assignments: { none: { endedAt: null } } }, take: 2 });
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    // A finished repair of 4 days (in the last 90 days) and a cancelled one (not counted).
    await prisma.repair.create({ data: { wheelchairId: chairs[0]!.id, openedAt: new Date(now - 10 * day), closedAt: new Date(now - 6 * day) } });
    await prisma.repair.create({ data: { wheelchairId: chairs[0]!.id, openedAt: new Date(now - 30 * day), closedAt: new Date(now - 1 * day), cancelledAt: new Date(now - day) } });
    // A chair in repair for 20 days.
    await prisma.wheelchair.update({ where: { id: chairs[1]!.id }, data: { condition: 'in_repair' } });
    await prisma.repair.create({ data: { wheelchairId: chairs[1]!.id, openedAt: new Date(now - 20 * day) } });
    const sapir = await prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } });
    await prisma.patient.create({ data: { firstName: 'ממתין', lastName: 'לוח', departmentId: sapir.id, waitingSince: new Date() } });

    const { body } = await board.get('/dashboard');
    const closedRecently = await prisma.repair.findMany({ where: { closedAt: { gte: new Date(now - 90 * day) }, cancelledAt: null } });
    const average = closedRecently.reduce((s, r) => s + (r.closedAt!.getTime() - r.openedAt.getTime()) / day, 0) / closedRecently.length;
    expect(body.repairs.averageDays).toBeCloseTo(average, 0);
    expect(body.repairs.overdue).toBeGreaterThanOrEqual(1);
    expect(body.repairs.oldest.days).toBeGreaterThanOrEqual(20);
    expect(body.waitingByDepartment).toContainEqual(expect.objectContaining({ departmentId: sapir.id, name: 'ספיר', count: 1 }));
  });

  it('requires a login', async () => {
    const { default: request } = await import('supertest');
    expect((await request(app.getHttpServer()).get('/api/v1/wheelchairs')).status).toBe(401);
  });
});

describe('add / edit (physiotherapist and manager; management is view-only)', () => {
  it('adds a chair in the chosen storage room, with the next code, a history entry and an audit entry', async () => {
    const res = await physio.post('/wheelchairs', await newChairBody());
    expect(res.status).toBe(201);
    expect(res.body.assetCode).toBe('WC-43');
    const detail = (await physio.get(`/wheelchairs/${res.body.id}`)).body;
    expect(detail.status).toBe('available');
    expect(detail.location.name).toBe('מחסן מבואה');
    expect(detail.locationHistory.map((e: { reason: string; actor: string }) => [e.reason, e.actor])).toEqual([
      ['קליטה למלאי', physio.user.fullName],
    ]);
    expect(await prisma.auditLog.count({ where: { action: 'wheelchair.created', actorId: physio.user.id } })).toBe(1);
  });

  it('refuses management (403) and invalid input (400, Hebrew field messages)', async () => {
    expect((await board.post('/wheelchairs', await newChairBody())).status).toBe(403);
    const noStorage = await physio.post('/wheelchairs', { ...(await newChairBody()), storageLocationId: '' });
    expect(noStorage.status).toBe(400);
    expect(noStorage.body.errors).toContainEqual({ path: 'storageLocationId', message: 'יש לבחור מחסן' });
    const inWard = await physio.post('/wheelchairs', { ...(await newChairBody()), storageLocationId: await locationId('ספיר') });
    expect(inWard.body.errors).toContainEqual({ path: 'storageLocationId', message: 'יש לבחור מחסן' });
    const noModel = await physio.post('/wheelchairs', { ...(await newChairBody()), modelId: '' });
    expect(noModel.body.errors[0]).toEqual({ path: 'modelId', message: 'יש לבחור דגם' });
  });

  it('moving an unassigned chair between storage rooms is a recorded move; the audit keeps only what changed', async () => {
    const created = (await physio.post('/wheelchairs', await newChairBody())).body;
    const body = { ...(await newChairBody()), storageLocationId: await locationId('מחסן פיזיותרפיה'), notes: 'בדיקה' };
    expect((await physio.put(`/wheelchairs/${created.id}`, body)).status).toBe(200);
    const detail = (await physio.get(`/wheelchairs/${created.id}`)).body;
    expect(detail.locationHistory[0]).toMatchObject({ reason: 'העברה בין מחסנים', fromLocationName: 'מחסן מבואה', toLocationName: 'מחסן פיזיותרפיה' });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'wheelchair.updated' } });
    expect(Object.keys(audit.after as object).sort()).toEqual(['notes', 'storageLocationId']);
  });

  it('repair on an assigned chair keeps the patient and never sets a storage room', async () => {
    const assigned = (await all('&status=assigned'))[0]!;
    const before = (await physio.get(`/wheelchairs/${assigned.id}`)).body;
    const w = before.wheelchair;
    const res = await physio.put(`/wheelchairs/${w.id}`, {
      ...(await newChairBody()),
      modelId: w.modelId,
      seatSizeId: w.seatSizeId,
      condition: 'in_repair',
      storageLocationId: await locationId('מחסן מבואה'),
    });
    expect(res.status).toBe(200);
    expect(res.body.storageLocationId).toBeNull();
    // Phase 4b: the edit form does not change the condition; the repair action does.
    expect((await physio.get(`/wheelchairs/${w.id}`)).body.status).toBe('assigned');
    expect((await physio.post(`/wheelchairs/${w.id}/repairs`, { note: 'תקלה' })).status).toBe(200);
    const after = (await physio.get(`/wheelchairs/${w.id}`)).body;
    expect(after.status).toBe('in_repair');
    expect(after.currentAssignment.id).toBe(before.currentAssignment.id);
    expect(after.location).toEqual(before.location);
  });
});

describe('retire ("הוצאה משימוש") – physio manager only', () => {
  it('physiotherapist 403; assigned chair 409; free chair retired with reason; twice 409', async () => {
    const free = (await all('&status=available'))[0]!;
    const assigned = (await all('&status=assigned'))[0]!;
    expect((await physio.post(`/wheelchairs/${free.id}/retire`, { reason: 'שבור' })).status).toBe(403);
    expect((await manager.post(`/wheelchairs/${free.id}/retire`, { reason: '' })).body.message).toBe('יש לכתוב את סיבת ההוצאה משימוש');
    const busy = await manager.post(`/wheelchairs/${assigned.id}/retire`, { reason: 'שבור' });
    expect(busy.status).toBe(409);
    expect(busy.body.message).toContain('יש להחזיר אותו קודם למחסן');

    const res = await manager.post(`/wheelchairs/${free.id}/retire`, { reason: 'שלדה סדוקה' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ lifecycle: 'retired', retirementReason: 'שלדה סדוקה' });
    const detail = (await manager.get(`/wheelchairs/${free.id}`)).body;
    expect(detail.status).toBe('retired');
    expect(detail.location).toBeNull();
    expect((await manager.post(`/wheelchairs/${free.id}/retire`, { reason: 'שוב' })).status).toBe(409);
    expect(await prisma.wheelchair.count()).toBe(42);
  });
});

describe('QR labels (Phase 3a)', () => {
  it('every chair has its own random token, separate from the id and the chair code', async () => {
    const chairs = await prisma.wheelchair.findMany({ select: { id: true, assetNumber: true, qrToken: true } });
    expect(chairs).toHaveLength(42);
    expect(new Set(chairs.map((c) => c.qrToken)).size).toBe(42);
    for (const c of chairs) {
      expect(c.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(c.qrToken).not.toContain(c.id);
    }
    // A new chair gets a token too, and the chair page returns it.
    const created = await physio.post('/wheelchairs', await newChairBody());
    const detail = await physio.get(`/wheelchairs/${created.body.id}`);
    expect(detail.body.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it('a scanned token opens the chair (id only, no patient data); unknown tokens get a Hebrew 404; a login is required', async () => {
    const chair = await prisma.wheelchair.findFirstOrThrow({ where: { assignments: { some: { endedAt: null } } } });
    const res = await board.get(`/wheelchairs/by-qr/${chair.qrToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: chair.id });

    for (const bad of ['AAAAAAAAAAAAAAAAAAAAAA', 'not a token', chair.id]) {
      const missing = await board.get(`/wheelchairs/by-qr/${encodeURIComponent(bad)}`);
      expect(missing.status).toBe(404);
      expect(missing.body.message).toBe(QR_NOT_FOUND_MESSAGE);
    }
    expect((await request(app.getHttpServer()).get(`/api/v1/wheelchairs/by-qr/${chair.qrToken}`)).status).toBe(401);
  });

  it('replacing the token (physio manager) makes the old label stop working, and is audited without the tokens', async () => {
    const chair = await prisma.wheelchair.findFirstOrThrow({ orderBy: { assetNumber: 'asc' } });
    expect((await physio.post(`/wheelchairs/${chair.id}/rotate-qr`)).status).toBe(403);

    const rotated = await manager.post(`/wheelchairs/${chair.id}/rotate-qr`);
    expect(rotated.status).toBe(200);
    expect(rotated.body.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(rotated.body.qrToken).not.toBe(chair.qrToken);

    expect((await physio.get(`/wheelchairs/by-qr/${chair.qrToken}`)).status).toBe(404);
    expect((await physio.get(`/wheelchairs/by-qr/${rotated.body.qrToken}`)).body).toEqual({ id: chair.id });
    expect((await physio.get(`/wheelchairs/${chair.id}`)).body.qrToken).toBe(rotated.body.qrToken);

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'wheelchair.qr_rotated', entityId: chair.id } });
    expect(audit.after).toEqual({ assetCode: 'WC-1' });
    expect(JSON.stringify(audit)).not.toContain(rotated.body.qrToken);
    expect(JSON.stringify(audit)).not.toContain(chair.qrToken);

    expect((await manager.post('/wheelchairs/00000000-0000-0000-0000-000000000000/rotate-qr')).status).toBe(404);
  });

  it('the database refuses a malformed or duplicate token', async () => {
    const [a, b] = await prisma.wheelchair.findMany({ take: 2, orderBy: { assetNumber: 'asc' } });
    await expect(prisma.wheelchair.update({ where: { id: a!.id }, data: { qrToken: 'bad token!' } })).rejects.toThrow();
    await expect(prisma.wheelchair.update({ where: { id: a!.id }, data: { qrToken: b!.qrToken } })).rejects.toThrow();
  });
});

describe('QR label data (Phase 3b)', () => {
  it('returns code + token in chair-code order, skips unknown ids, and needs labels.print', async () => {
    const chairs = await prisma.wheelchair.findMany({ where: { assetNumber: { in: [7, 2, 30] } } });
    const ids = [...chairs.map((c) => c.id), '00000000-0000-0000-0000-000000000000', 'not-an-id', chairs[0]!.id];
    const res = await physio.post('/wheelchairs/qr-labels', { ids });
    expect(res.status).toBe(200);
    expect(res.body.map((r: { assetCode: string }) => r.assetCode)).toEqual(['WC-2', 'WC-7', 'WC-30']);
    for (const row of res.body as Array<{ id: string; qrToken: string }>) {
      expect(row.qrToken).toBe(chairs.find((c) => c.id === row.id)!.qrToken);
    }
    expect((await board.post('/wheelchairs/qr-labels', { ids })).status).toBe(403);
    const empty = await physio.post('/wheelchairs/qr-labels', { ids: [] });
    expect(empty.status).toBe(400);
    expect(empty.body.message).toContain('יש לבחור כיסאות להדפסה');
  });
});
