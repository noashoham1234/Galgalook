import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  DUPLICATE_SERIAL_CODE,
  OVER_RECEIVE_CODE,
  RECEIPT_MESSAGES,
  type ChairRequestView,
  type NotificationsResponse,
  type OrderView,
  type ReceiptView,
  type WheelchairDetail,
} from '@galgalook/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs } from '../seed/seed.ts';
import { RECEIPT_TRANSACTION } from './receipts.service.ts';

/** Phase 5b: receiving chairs from an order or without one. */
const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let manager: Awaited<ReturnType<typeof loginAs>>;
let board: Awaited<ReturnType<typeof loginAs>>;
let physio: Awaited<ReturnType<typeof loginAs>>;
let counter = 0;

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

/** An order: TIS 45X45 × 3 and ריקליינר 40X40 × 1. */
async function order(lines?: object[]) {
  const { tis, recliner, s4545, s4040 } = await catalog();
  const supplier = await manager.post('/suppliers', { name: `ספק ${++counter}` });
  const s = (supplier.body as Array<{ id: string; name: string }>).find((x) => x.name === `ספק ${counter}`)!;
  const res = await manager.post('/orders', {
    supplierId: s.id,
    orderedOn: '2026-12-01',
    lines: lines ?? [
      { modelId: tis.id, seatSizeId: s4545.id, quantity: 3 },
      { modelId: recliner.id, seatSizeId: s4040.id, quantity: 1 },
    ],
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as OrderView;
}

const fromOrder = async (o: OrderView, quantities: number[], extra: object = {}) => {
  const { storage } = await catalog();
  return {
    source: 'order',
    idempotencyKey: randomUUID(),
    orderId: o.id,
    storageLocationId: storage.id,
    receivedOn: '2026-12-03',
    lines: o.lines.map((l, i) => ({ orderLineId: l.id, quantity: quantities[i] ?? 0 })),
    ...extra,
  };
};

describe('receiving from an order', () => {
  it('creates one chair per item: own code + token, storage, date, no manufacturer; partial → all; audited', async () => {
    const o = await order();
    const res = await manager.post('/receipts', await fromOrder(o, [2, 0]));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const receipt = res.body as ReceiptView;
    expect(receipt).toMatchObject({ source: 'order', storageLocationName: 'מחסן מבואה', receivedOn: '2026-12-03', totalChairs: 2 });
    expect(receipt.order?.orderNumber).toBe(o.orderNumber);
    const chairs = await prisma.wheelchair.findMany({ where: { id: { in: receipt.chairIds } }, include: { locationEvents: true } });
    expect(chairs).toHaveLength(2);
    expect(new Set(chairs.map((c) => c.qrToken)).size).toBe(2);
    for (const c of chairs) {
      expect(c).toMatchObject({ manufacturer: null, condition: 'ready', lifecycle: 'active', ownership: 'institution' });
      expect(c.acquisitionDate?.toISOString().slice(0, 10)).toBe('2026-12-03');
      expect(c.storageLocationId).not.toBeNull();
      expect(c.locationEvents).toHaveLength(1);
    }
    const detail = (await physio.get(`/wheelchairs/${receipt.chairIds[0]}`)).body as WheelchairDetail;
    expect(detail.status).toBe('available');

    let after = (await manager.get(`/orders/${o.id}`)).body as OrderView;
    expect(after.status).toBe('partial');
    expect(after.lines.map((l) => l.received)).toEqual([2, 0]);
    expect(after.receipts).toEqual([expect.objectContaining({ receiptNumber: receipt.receiptNumber, totalChairs: 2 })]);

    expect((await board.post('/receipts', await fromOrder(o, [1, 1]))).status).toBe(201);
    after = (await manager.get(`/orders/${o.id}`)).body as OrderView;
    expect(after.status).toBe('received');
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: receipt.id, action: 'receipt.created' } });
    expect((audit.after as { assetCodes: string[] }).assetCodes).toHaveLength(2);
  });

  it('more than ordered needs a confirmation (nothing created before it); a cancelled order is refused', async () => {
    const o = await order();
    const body = await fromOrder(o, [4, 0]);
    const refused = await manager.post('/receipts', body);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe(OVER_RECEIVE_CODE);
    expect(refused.body.message).toContain('הוזמנו 3');
    expect(await prisma.wheelchair.count()).toBe(0);
    const ok = await manager.post('/receipts', { ...body, allowOverReceive: true });
    expect(ok.status).toBe(201);
    expect(((await manager.get(`/orders/${o.id}`)).body as OrderView).lines[0]!.received).toBe(4);

    const cancelled = await order();
    await manager.post(`/orders/${cancelled.id}/cancel`, {});
    const res = await manager.post('/receipts', await fromOrder(cancelled, [1, 0]));
    expect(res.status).toBe(409);
    expect(res.body.message).toBe(RECEIPT_MESSAGES.orderCancelled);
  });

  it('the same key twice (double click, also at the same moment) creates the chairs once', async () => {
    const o = await order();
    const body = await fromOrder(o, [3, 1]);
    const [a, b] = await Promise.all([manager.post('/receipts', body), manager.post('/receipts', body)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.id).toBe(b.body.id);
    const again = await manager.post('/receipts', body);
    expect(again.body.id).toBe(a.body.id);
    expect(await prisma.wheelchair.count()).toBe(4);
    expect(await prisma.receipt.count()).toBe(1);
  });

  it('a request of the order stays "הוזמן"; its requester is told "הכיסא שהוזמן הגיע", others waiting get ONE matching notice', async () => {
    const { tis, s4545 } = await catalog();
    // An order of ONE TIS 45X45: the first request is linked to it automatically, the second stays open.
    const o = await order([{ modelId: tis.id, seatSizeId: s4545.id, quantity: 1 }]);
    const department = await prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } });
    const patient = (n: string) => prisma.patient.create({ data: { firstName: n, lastName: 'קליטה', departmentId: department.id } });
    const linked = (await physio.post('/chair-requests', { patientId: (await patient('מקושר')).id, modelId: tis.id, seatSizeId: s4545.id })).body as ChairRequestView;
    expect(linked.order?.id).toBe(o.id);
    const other = await loginAs(app, prisma, 'physio two', 'physiotherapist');
    const open = (await other.post('/chair-requests', { patientId: (await patient('ממתין')).id, modelId: tis.id, seatSizeId: s4545.id })).body as ChairRequestView;
    expect(open.status).toBe('open');

    const res = await manager.post('/receipts', await fromOrder(o, [3], { allowOverReceive: true }));
    expect(res.body.requestsNotified).toBe(1);
    expect((await prisma.chairRequest.findUniqueOrThrow({ where: { id: linked.id } })).status).toBe('ordered');

    const mine = (await physio.get('/notifications')).body as NotificationsResponse;
    const arrived = mine.items.filter((n) => n.kind === 'ordered_chair_arrived');
    expect(arrived).toHaveLength(1);
    expect(arrived[0]!.chair?.stillAvailable).toBe(true);
    expect(mine.items.filter((n) => n.kind === 'matching_chair')).toHaveLength(0);
    // The other physiotherapist: one "כיסא מתאים התפנה" for 3 chairs (one per receiving line).
    const theirs = (await other.get('/notifications')).body as NotificationsResponse;
    expect(theirs.items.filter((n) => n.kind === 'matching_chair')).toHaveLength(1);
  });

  it('a slow moment (the order locked by someone else for 6 s) does not fail a receiving of 30 chairs', async () => {
    const o = await order([{ modelId: (await catalog()).tis.id, seatSizeId: (await catalog()).s4545.id, quantity: 30 }]);
    const body = await fromOrder(o, [30]);
    // Another connection holds the order row for 6 s – longer than Prisma's default 5 s transaction limit.
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM orders WHERE id = ${o.id}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT pg_sleep(6)::text`;
      },
      { timeout: 20_000 },
    );
    await new Promise((r) => setTimeout(r, 300));
    const started = Date.now();
    const res = await manager.post('/receipts', body);
    await holder;
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(Date.now() - started).toBeGreaterThan(5_000);
    expect(res.body.totalChairs).toBe(30);
    expect(RECEIPT_TRANSACTION.timeout).toBeGreaterThanOrEqual(30_000);
  }, 30_000);
});

describe('receiving without an order', () => {
  const body = async (extra: object = {}) => {
    const { recliner, s4040, storage } = await catalog();
    return {
      source: 'donation',
      idempotencyKey: randomUUID(),
      modelId: recliner.id,
      seatSizeId: s4040.id,
      quantity: 2,
      storageLocationId: storage.id,
      receivedOn: '2026-12-02',
      ...extra,
    };
  };

  it('a donation; "אחר" needs a note; too many refused', async () => {
    const res = await board.post('/receipts', await body({ serialNumbers: ['SN-1', ''] }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ source: 'donation', order: null, totalChairs: 2 });
    const serials = (res.body as ReceiptView).lines[0]!.chairs.map((c) => c.serialNumber);
    expect(serials).toEqual(['SN-1', null]);

    const other = await manager.post('/receipts', await body({ source: 'other' }));
    expect(other.status).toBe(400);
    expect(other.body.errors[0]).toEqual({ path: 'note', message: RECEIPT_MESSAGES.noteForOther });
    expect((await manager.post('/receipts', await body({ source: 'other', note: 'הועבר ממוסד אחר' }))).status).toBe(201);
    expect((await manager.post('/receipts', await body({ quantity: 201 }))).status).toBe(400);
  });

  it('an existing serial number (or one typed twice) needs a confirmation', async () => {
    await manager.post('/receipts', await body({ quantity: 1, serialNumbers: ['ABC-1'] }));
    const dup = await manager.post('/receipts', await body({ quantity: 2, serialNumbers: ['abc-1', 'X'] }));
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe(DUPLICATE_SERIAL_CODE);
    expect(dup.body.message).toContain('כבר קיים בכיסא WC-1');
    const twice = await manager.post('/receipts', await body({ quantity: 2, serialNumbers: ['Y', 'Y'] }));
    expect(twice.body.message).toContain('הוזן פעמיים');
    expect((await manager.post('/receipts', await body({ quantity: 2, serialNumbers: ['abc-1'], allowDuplicateSerials: true }))).status).toBe(201);
  });

  it('a large receiving: 200 chairs in one go, each with its own code', async () => {
    const res = await manager.post('/receipts', await body({ quantity: 200 }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const receipt = res.body as ReceiptView;
    expect(receipt.totalChairs).toBe(200);
    expect(new Set(receipt.lines[0]!.chairs.map((c) => c.assetNumber)).size).toBe(200);
    expect(await prisma.locationEvent.count()).toBe(200);
    expect((await manager.get('/receipts')).body).toHaveLength(1);
  }, 30_000);

  it('physiotherapists cannot receive or see receivings', async () => {
    expect((await physio.post('/receipts', await body())).status).toBe(403);
    expect((await physio.get('/receipts')).status).toBe(403);
  });
});
