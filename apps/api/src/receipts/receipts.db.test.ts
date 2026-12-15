import type { NestExpressApplication } from '@nestjs/platform-express';
import { ADDITION_MESSAGES, DUPLICATE_SERIAL_CODE, type ChairAdditionView, type ChairRequestView, type NotificationsResponse, type WheelchairDetail } from '@galgalook/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs } from '../seed/seed.ts';
import { ADDITION_TRANSACTION } from './receipts.service.ts';

/** "הוספת כיסאות" (2026-12-07; no orders): one or more models into one storage room on a date. */
const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let manager: Awaited<ReturnType<typeof loginAs>>;
let board: Awaited<ReturnType<typeof loginAs>>;
let physio: Awaited<ReturnType<typeof loginAs>>;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  manager = await loginAs(app, prisma, 'manager', 'physio_manager');
  board = await loginAs(app, prisma, 'board', 'management');
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const catalog = async () => ({
  tis: await prisma.wheelchairModel.findUniqueOrThrow({ where: { name: 'TIS' } }),
  recliner: await prisma.wheelchairModel.findUniqueOrThrow({ where: { name: 'ריקליינר' } }),
  s4545: await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 45, depthCm: 45 } }),
  s4040: await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 40, depthCm: 40 } }),
  storage: await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } }),
});

async function body(extra: object = {}) {
  const { tis, recliner, s4545, s4040, storage } = await catalog();
  return {
    idempotencyKey: randomUUID(),
    storageLocationId: storage.id,
    receivedOn: '2026-12-07',
    note: 'נקנו לפי הזמנה של המוסד',
    lines: [
      { modelId: tis.id, seatSizeId: s4545.id, quantity: 2, serialNumbers: ['SN-1', ''] },
      { modelId: recliner.id, seatSizeId: s4040.id, quantity: 1 },
    ],
    ...extra,
  };
}

describe('adding chairs', () => {
  it('several models at once: one chair each, own code + token, storage room, the chosen date, history, audit', async () => {
    const res = await physio.post('/wheelchair-additions', await body({ receivedOn: '2025-03-15' }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const a = res.body as ChairAdditionView;
    expect(a).toMatchObject({ storageLocationName: 'מחסן מבואה', receivedOn: '2025-03-15', totalChairs: 3, note: 'נקנו לפי הזמנה של המוסד' });
    expect(a.lines.map((l) => [l.modelName, l.seatSizeLabel, l.quantity])).toEqual([['TIS', '45X45', 2], ['ריקליינר', '40X40', 1]]);
    expect(a.lines[0]!.chairs.map((c) => c.serialNumber)).toEqual(['SN-1', null]);
    const chairs = await prisma.wheelchair.findMany({ where: { id: { in: a.chairIds } }, include: { locationEvents: true } });
    expect(new Set(chairs.map((c) => c.qrToken)).size).toBe(3);
    for (const c of chairs) {
      expect(c).toMatchObject({ manufacturer: null, condition: 'ready', ownership: 'institution' });
      expect(c.acquisitionDate?.toISOString().slice(0, 10)).toBe('2025-03-15');
      expect(c.locationEvents).toHaveLength(1);
    }
    expect(((await physio.get(`/wheelchairs/${a.chairIds[0]}`)).body as WheelchairDetail).status).toBe('available');
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: a.id, action: 'wheelchairs.added' } });
    expect((audit.after as { assetCodes: string[] }).assetCodes).toHaveLength(3);
    // A future date is fine too.
    expect((await manager.post('/wheelchair-additions', await body({ receivedOn: '2027-01-01', lines: (await body()).lines.slice(1) }))).status).toBe(201);
  });

  it('the same key twice (a double click, also at the same moment) creates the chairs once', async () => {
    const data = await body();
    const [a, b] = await Promise.all([manager.post('/wheelchair-additions', data), manager.post('/wheelchair-additions', data)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.id).toBe(b.body.id);
    expect(await prisma.wheelchair.count()).toBe(3);
  });

  it('an existing serial number (or one typed twice) needs a confirmation; a storage room only; management may add chairs too (2026-12-15)', async () => {
    await manager.post('/wheelchair-additions', await body());
    const dup = await manager.post('/wheelchair-additions', await body());
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe(DUPLICATE_SERIAL_CODE);
    expect(dup.body.message).toContain('SN-1 כבר קיים בכיסא');
    expect((await manager.post('/wheelchair-additions', await body({ allowDuplicateSerials: true }))).status).toBe(201);
    const dept = await prisma.location.findFirstOrThrow({ where: { type: 'department' } });
    const wrong = await manager.post('/wheelchair-additions', await body({ storageLocationId: dept.id, allowDuplicateSerials: true }));
    expect(wrong.status).toBe(400);
    expect(wrong.body.message).toBe(ADDITION_MESSAGES.storageMissing);
    expect((await board.post('/wheelchair-additions', await body({ allowDuplicateSerials: true }))).status).toBe(201);
  });

  it('patients waiting for that model + size get ONE "כיסא מתאים התפנה" per line', async () => {
    const { tis, s4545 } = await catalog();
    const department = await prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } });
    const patient = await prisma.patient.create({ data: { firstName: 'ממתין', lastName: 'הוספה', departmentId: department.id } });
    const request = (await physio.post('/chair-requests', { patientId: patient.id, modelId: tis.id, seatSizeId: s4545.id })).body as ChairRequestView;
    expect(request.status).toBe('open');
    await manager.post('/wheelchair-additions', await body());
    const bell = (await physio.get('/notifications')).body as NotificationsResponse;
    expect(bell.items.filter((n) => n.kind === 'matching_chair')).toHaveLength(1);
    expect((await prisma.chairRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe('open');
  });

  it('a large addition (200 chairs) and a slow moment (the same key locked elsewhere for 6 s) both succeed', async () => {
    const { tis, s4545 } = await catalog();
    const big = await manager.post('/wheelchair-additions', await body({ lines: [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 200 }] }));
    expect(big.status, JSON.stringify(big.body)).toBe(201);
    expect(big.body.totalChairs).toBe(200);
    const data = await body({ lines: [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 30 }] });
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`galgalook:receipt:${data.idempotencyKey}`}))`;
        await tx.$queryRaw`SELECT pg_sleep(6)::text`;
      },
      { timeout: 20_000 },
    );
    await new Promise((r) => setTimeout(r, 300));
    const started = Date.now();
    const res = await manager.post('/wheelchair-additions', data);
    await holder;
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(Date.now() - started).toBeGreaterThan(5_000);
    expect(ADDITION_TRANSACTION.timeout).toBeGreaterThanOrEqual(30_000);
  }, 40_000);
});
