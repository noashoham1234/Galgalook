import type { NestExpressApplication } from '@nestjs/platform-express';
import { ORDER_MESSAGES, SUPPLIER_MESSAGES, type ChairRequestView, type LastPrice, type NotificationsResponse, type OrderSaveResult, type OrderView, type SupplierView } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs } from '../seed/seed.ts';

/** Phase 5a: suppliers, orders, prices only for orders.prices, requests linked to orders. */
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
});

async function supplier(name = `ספק ${++counter}`) {
  const res = await manager.post('/suppliers', { name, contactName: 'איש קשר הדגמה', phone: '03-1234567' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as SupplierView[]).find((s) => s.name === name)!;
}

async function order(supplierId: string) {
  const { tis, recliner, s4545, s4040 } = await catalog();
  const res = await manager.post('/orders', {
    supplierId,
    orderedOn: '2026-12-01',
    note: 'הזמנה לבדיקה',
    lines: [
      // A "manufacturer" sent by an old client is ignored (no יצרן on orders since 2026-12-06).
      { modelId: tis.id, seatSizeId: s4545.id, quantity: 3, manufacturer: 'יצרן הדגמה', unitPrice: '1,250.5' },
      { modelId: recliner.id, seatSizeId: s4040.id, quantity: 1 },
    ],
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as OrderView;
}

describe('suppliers', () => {
  it('adds, edits, deactivates; names are unique ignoring case and spaces; audited', async () => {
    const s = await supplier('Medi Supply');
    expect(s).toMatchObject({ contactName: 'איש קשר הדגמה', phone: '03-1234567', active: true, openOrders: 0 });
    const dup = await manager.post('/suppliers', { name: '  medi supply ' });
    expect(dup.status).toBe(409);
    expect(dup.body.errors[0]).toEqual({ path: 'name', message: SUPPLIER_MESSAGES.nameTaken });
    expect((await manager.post('/suppliers', { name: 'ספק', phone: 'abc' })).status).toBe(400);

    const edited = await board.patch(`/suppliers/${s.id}`, { contactName: '', phone: '+972 3 765 4321' });
    expect(edited.status).toBe(200);
    expect((edited.body as SupplierView[]).find((x) => x.id === s.id)).toMatchObject({ contactName: null, phone: '+972 3 765 4321' });
    await manager.patch(`/suppliers/${s.id}`, { active: false });
    expect((await prisma.supplier.findUniqueOrThrow({ where: { id: s.id } })).active).toBe(false);

    const actions = (await prisma.auditLog.findMany({ where: { entityId: s.id }, orderBy: { at: 'asc' } })).map((a) => a.action);
    expect(actions).toEqual(['supplier.created', 'supplier.updated', 'supplier.updated']);
  });

  it('a deactivated supplier cannot get a new order', async () => {
    const s = await supplier();
    await manager.patch(`/suppliers/${s.id}`, { active: false });
    const { tis, s4545 } = await catalog();
    const res = await manager.post('/orders', { supplierId: s.id, orderedOn: '2026-12-01', lines: [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 1 }] });
    expect(res.status).toBe(400);
    expect(res.body.errors[0].path).toBe('supplierId');
  });
});

describe('orders', () => {
  it('creates an order with lines; status "open"; numbered; prices for manager and management', async () => {
    const s = await supplier();
    const o = await order(s.id);
    expect(o).toMatchObject({ status: 'open', orderedOn: '2026-12-01', note: 'הזמנה לבדיקה', totalQuantity: 4, totalReceived: 0, totalPrice: 3751.5 });
    expect(o.orderNumber).toBeGreaterThan(0);
    expect(o.lines.map((l) => [l.modelName, l.seatSizeLabel, l.quantity, l.unitPrice])).toEqual([
      ['TIS', '45X45', 3, 1250.5],
      ['ריקליינר', '40X40', 1, null],
    ]);
    const asBoard = (await board.get(`/orders/${o.id}`)).body as OrderView;
    expect(asBoard.lines[0]!.unitPrice).toBe(1250.5);
    const second = await order(s.id);
    expect(second.orderNumber).toBe(o.orderNumber + 1);
    expect((await manager.get('/suppliers')).body[0]).toMatchObject({ openOrders: 2, totalOrders: 2 });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: o.id, action: 'order.created' } });
    expect(audit.after).toMatchObject({ lines: ['TIS · 45X45 × 3 · ₪1,250.50', 'ריקליינר · 40X40 × 1'] });
    expect(await prisma.orderLine.count({ where: { manufacturer: { not: null } } })).toBe(0);
  });

  it('physiotherapists cannot see orders or suppliers at all (so never a price)', async () => {
    const s = await supplier();
    const o = await order(s.id);
    for (const path of ['/orders', `/orders/${o.id}`, '/suppliers']) expect((await physio.get(path)).status, path).toBe(403);
  });

  it('refuses bad input: no lines, quantity 0, bad price, unknown model, bad date', async () => {
    const s = await supplier();
    const { tis, s4545 } = await catalog();
    const base = { supplierId: s.id, orderedOn: '2026-12-01' };
    const line = { modelId: tis.id, seatSizeId: s4545.id, quantity: 1 };
    const bad = async (body: object, path: string) => {
      const res = await manager.post('/orders', body);
      expect(res.status, JSON.stringify(res.body)).toBe(400);
      expect(res.body.errors.map((e: { path: string }) => e.path)).toContain(path);
    };
    await bad({ ...base, lines: [] }, 'lines');
    await bad({ ...base, lines: [{ ...line, quantity: 0 }] }, 'lines.0.quantity');
    await bad({ ...base, lines: [{ ...line, unitPrice: '12.345' }] }, 'lines.0.unitPrice');
    await bad({ ...base, lines: [{ ...line, modelId: '00000000-0000-0000-0000-000000000000' }] }, 'lines.0.modelId');
    await bad({ ...base, orderedOn: '2026-02-30', lines: [line] }, 'orderedOn');
    expect(await prisma.order.count()).toBe(0);
  });

  it('edits header and lines (kept, changed, removed, added); audits only what changed', async () => {
    const s = await supplier();
    const other = await supplier();
    const o = await order(s.id);
    const { tis, s4040 } = await catalog();
    const res = await manager.put(`/orders/${o.id}`, {
      supplierId: other.id,
      orderedOn: '2026-12-02',
      note: '',
      lines: [
        { id: o.lines[0]!.id, modelId: tis.id, seatSizeId: o.lines[0]!.seatSizeId, quantity: 5, unitPrice: 1250.5 },
        { modelId: tis.id, seatSizeId: s4040.id, quantity: 2 },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const updated = res.body as OrderView;
    expect(updated.supplier.id).toBe(other.id);
    expect(updated.note).toBeNull();
    expect(updated.lines.map((l) => [l.seatSizeLabel, l.quantity])).toEqual([['45X45', 5], ['40X40', 2]]);
    expect(updated.lines[0]!.id).toBe(o.lines[0]!.id);
    expect(await prisma.orderLine.count({ where: { orderId: o.id } })).toBe(2);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: o.id, action: 'order.updated' } });
    expect(Object.keys(audit.after as object).sort()).toEqual(['lines', 'note', 'orderedOn', 'supplier']);
  });

  it('cancels once; a cancelled order cannot be edited or cancelled again', async () => {
    const o = await order((await supplier()).id);
    const res = await board.post(`/orders/${o.id}/cancel`, { reason: 'הספק לא יכול לספק' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'cancelled', cancelledBy: 'board', cancelReason: 'הספק לא יכול לספק' });
    const again = await manager.post(`/orders/${o.id}/cancel`, {});
    expect(again.status).toBe(409);
    expect(again.body.message).toBe(ORDER_MESSAGES.alreadyCancelled);
    const { tis, s4545 } = await catalog();
    const edit = await manager.put(`/orders/${o.id}`, { supplierId: o.supplier.id, orderedOn: o.orderedOn, lines: [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 1 }] });
    expect(edit.status).toBe(409);
    expect((await manager.get('/orders?status=active')).body).toEqual([]);
    expect((await manager.get('/orders')).body).toHaveLength(1);
  });
});

describe('chair requests linked to orders', () => {
  /** A request for TIS 51X40 – a size the test orders do not have, so it is never linked automatically. */
  async function chairRequest() {
    const department = await prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } });
    const patient = await prisma.patient.create({ data: { firstName: `הזמנה ${++counter}`, lastName: 'הדגמה', departmentId: department.id } });
    const { tis } = await catalog();
    const s5140 = await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 51, depthCm: 40 } });
    const res = await physio.post('/chair-requests', { patientId: patient.id, modelId: tis.id, seatSizeId: s5140.id, urgency: 7 });
    expect(res.status).toBe(201);
    return res.body as ChairRequestView;
  }

  it('"הוזמן" with an order links them: the request shows the order (no price), the order lists the request', async () => {
    const o = await order((await supplier('ספק קישור')).id);
    const r = await chairRequest();
    const res = await manager.post(`/chair-requests/${r.id}/status`, { status: 'ordered', orderId: o.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.order).toEqual({ id: o.id, orderNumber: o.orderNumber, supplierName: 'ספק קישור' });
    // The requester sees the link too, without any price.
    const mine = ((await physio.get('/chair-requests')).body as ChairRequestView[])[0]!;
    expect(JSON.stringify(mine)).not.toContain('1250');
    expect(mine.order?.orderNumber).toBe(o.orderNumber);
    const withRequests = (await manager.get(`/orders/${o.id}`)).body as OrderView;
    expect(withRequests.requests).toEqual([
      expect.objectContaining({ id: r.id, status: 'ordered', urgency: 7, modelName: 'TIS', seatSizeLabel: '51X40' }),
    ]);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: r.id, action: 'chair_request.status_changed' } });
    expect(audit.after).toMatchObject({ status: 'ordered', orderId: o.id, orderNumber: o.orderNumber });
  });

  it('"הוזמן" without an order still works; a cancelled or unknown order is refused with nothing changed', async () => {
    const plain = await chairRequest();
    const ok = await manager.post(`/chair-requests/${plain.id}/status`, { status: 'ordered', orderId: null });
    expect(ok.status).toBe(200);
    expect(ok.body.order).toBeNull();

    const o = await order((await supplier()).id);
    await manager.post(`/orders/${o.id}/cancel`, {});
    const r = await chairRequest();
    const cancelled = await manager.post(`/chair-requests/${r.id}/status`, { status: 'ordered', orderId: o.id });
    expect(cancelled.status).toBe(409);
    expect(cancelled.body.message).toBe(ORDER_MESSAGES.orderNotActive);
    expect((await manager.post(`/chair-requests/${r.id}/status`, { status: 'ordered', orderId: '00000000-0000-0000-0000-000000000000' })).status).toBe(404);
    expect((await prisma.chairRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('open');
  });

  it('SQL: a request cannot point at an order before it was ordered', async () => {
    const o = await order((await supplier()).id);
    const r = await chairRequest();
    await expect(prisma.chairRequest.update({ where: { id: r.id }, data: { orderId: o.id } })).rejects.toThrow();
  });
});

describe('requests marked "הוזמן" automatically by orders (2026-12-06)', () => {
  const department = () => prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } });
  /** A TIS 45X45 request with this urgency (created one after the other, so the order of creation counts). */
  async function request(urgency: number, agent = physio) {
    const patient = await prisma.patient.create({ data: { firstName: `אוטומטי ${++counter}`, lastName: 'הדגמה', departmentId: (await department()).id } });
    const { tis, s4545 } = await catalog();
    const res = await agent.post('/chair-requests', { patientId: patient.id, modelId: tis.id, seatSizeId: s4545.id, urgency });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as ChairRequestView;
  }
  const status = async (id: string) => prisma.chairRequest.findUniqueOrThrow({ where: { id } });
  /** An order of TIS 45X45 × quantity (plus ריקליינר 40X40 × 1). */
  async function orderOf(quantity: number, supplierId?: string) {
    const { tis, recliner, s4545, s4040 } = await catalog();
    const res = await manager.post('/orders', {
      supplierId: supplierId ?? (await supplier()).id,
      orderedOn: '2026-12-05',
      lines: [
        { modelId: tis.id, seatSizeId: s4545.id, quantity },
        { modelId: recliner.id, seatSizeId: s4040.id, quantity: 1 },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as OrderSaveResult;
  }

  it('saving an order links up to N open requests: most urgent first, then the oldest; the rest stay open; bell + audit', async () => {
    const a = await request(5);
    const b = await request(9);
    const c = await request(5);
    const o = await orderOf(2);
    expect(o.requestsLinked).toBe(2);
    expect((await status(b.id)).status).toBe('ordered');
    expect((await status(a.id)).status).toBe('ordered');
    expect((await status(c.id))).toMatchObject({ status: 'open', orderId: null });
    expect(o.requests.map((r) => r.id).sort()).toEqual([a.id, b.id].sort());
    const bell = (await physio.get('/notifications')).body as NotificationsResponse;
    expect(bell.items.filter((n) => n.kind === 'chair_request_status' && n.requestStatus === 'ordered')).toHaveLength(2);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: a.id, action: 'chair_request.status_changed' } });
    expect(audit.after).toMatchObject({ status: 'ordered', orderId: o.id, via: 'order' });
  });

  it('a new request joins an active order of its model + size while there is room; then stays open', async () => {
    const o = await orderOf(2);
    const first = await request(4);
    expect(first.status).toBe('ordered');
    expect(first.order?.orderNumber).toBe(o.orderNumber);
    const second = await request(4);
    expect(second.status).toBe('ordered');
    const third = await request(10);
    expect(third).toMatchObject({ status: 'open', order: null });
    // A cancelled order never takes requests.
    await manager.post(`/orders/${o.id}/cancel`, {});
    expect((await request(4)).status).toBe('open');
  });

  it('a smaller quantity returns the least urgent extra request to "פתוחה" (no status fields), a removed model releases all of its own', async () => {
    const urgent = await request(9);
    const calm = await request(3);
    const o = await orderOf(2);
    const { tis, recliner, s4545, s4040 } = await catalog();
    const res = await manager.put(`/orders/${o.id}`, {
      supplierId: o.supplier.id,
      orderedOn: o.orderedOn,
      lines: [
        { id: o.lines[0]!.id, modelId: tis.id, seatSizeId: s4545.id, quantity: 1 },
        { id: o.lines[1]!.id, modelId: recliner.id, seatSizeId: s4040.id, quantity: 1 },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.requestsReleased).toBe(1);
    expect(await status(calm.id)).toMatchObject({ status: 'open', orderId: null, orderedAt: null, statusChangedAt: null });
    expect((await status(urgent.id)).status).toBe('ordered');
    const bell = (await physio.get('/notifications')).body as NotificationsResponse;
    expect(bell.items.some((n) => n.kind === 'chair_request_status' && n.requestStatus === 'open' && n.request?.id === calm.id)).toBe(true);

    // Removing the TIS model releases its last request too.
    const removed = await manager.put(`/orders/${o.id}`, {
      supplierId: o.supplier.id,
      orderedOn: o.orderedOn,
      lines: [{ id: o.lines[1]!.id, modelId: recliner.id, seatSizeId: s4040.id, quantity: 1 }],
    });
    expect(removed.body.requestsReleased).toBe(1);
    expect((await status(urgent.id)).status).toBe('open');
  });

  it('more room in an edit links more open requests', async () => {
    await request(5);
    await request(6);
    const o = await orderOf(1);
    expect(o.requestsLinked).toBe(1);
    const { tis, recliner, s4545, s4040 } = await catalog();
    const res = await manager.put(`/orders/${o.id}`, {
      supplierId: o.supplier.id,
      orderedOn: o.orderedOn,
      lines: [
        { id: o.lines[0]!.id, modelId: tis.id, seatSizeId: s4545.id, quantity: 3 },
        { id: o.lines[1]!.id, modelId: recliner.id, seatSizeId: s4040.id, quantity: 1 },
      ],
    });
    expect(res.body.requestsLinked).toBe(1);
    expect((res.body as OrderView).requests.filter((r) => r.status === 'ordered')).toHaveLength(2);
  });

  it('cancelling the order reopens its "הוזמן" requests; one already received stays; a cancelled request frees its place', async () => {
    const a = await request(8);
    const b = await request(7);
    const waiting = await request(2);
    const o = await orderOf(2);
    expect((await status(waiting.id)).status).toBe('open');
    // The requester cancels a linked request → the waiting one takes its place.
    expect((await physio.post(`/chair-requests/${b.id}/status`, { status: 'cancelled' })).status).toBe(200);
    expect(await status(waiting.id)).toMatchObject({ status: 'ordered', orderId: o.id });
    // One arrives and is marked received; then the order is cancelled.
    await manager.post(`/chair-requests/${a.id}/status`, { status: 'received' });
    const res = await manager.post(`/orders/${o.id}/cancel`, {});
    expect(res.status).toBe(200);
    expect((await status(a.id)).status).toBe('received');
    expect(await status(waiting.id)).toMatchObject({ status: 'open', orderId: null });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: o.id, action: 'order.cancelled' } });
    expect(audit.after).toMatchObject({ requestsReopened: 1 });
  });

  it('the manual "הוזמן" still works for a request of a model the system has no order for', async () => {
    const o = await orderOf(1);
    const department = await prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } });
    const patient = await prisma.patient.create({ data: { firstName: 'ידני', lastName: 'הדגמה', departmentId: department.id } });
    const { tis } = await catalog();
    const s5540 = await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 55, depthCm: 40 } });
    const r = (await physio.post('/chair-requests', { patientId: patient.id, modelId: tis.id, seatSizeId: s5540.id })).body as ChairRequestView;
    expect(r.status).toBe('open');
    expect((await manager.post(`/chair-requests/${r.id}/status`, { status: 'ordered', orderId: null })).status).toBe(200);
    expect((await manager.post(`/chair-requests/${(await request(5)).id}/status`, { status: 'ordered', orderId: o.id })).status).toBe(409);
  });
});

describe('last prices (2026-12-06)', () => {
  it('the newest order of the supplier with a price for that model + size; cancelled ignored; managers only', async () => {
    const { tis, s4545, s4040 } = await catalog();
    const s = await supplier();
    const other = await supplier();
    const post = (supplierId: string, orderedOn: string, lines: object[]) => manager.post('/orders', { supplierId, orderedOn, lines });
    await post(s.id, '2026-11-01', [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 1, unitPrice: 100 }, { modelId: tis.id, seatSizeId: s4040.id, quantity: 1, unitPrice: 50 }]);
    const newer = (await post(s.id, '2026-11-20', [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 1, unitPrice: 120 }])).body as OrderView;
    const cancelled = (await post(s.id, '2026-12-01', [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 1, unitPrice: 999 }])).body as OrderView;
    await manager.post(`/orders/${cancelled.id}/cancel`, {});
    await post(other.id, '2026-12-02', [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 1, unitPrice: 77 }]);

    const res = await board.get(`/orders/last-prices?supplierId=${s.id}`);
    expect(res.status).toBe(200);
    const prices = res.body as LastPrice[];
    expect(prices.find((p) => p.seatSizeId === s4545.id)).toEqual({ modelId: tis.id, seatSizeId: s4545.id, unitPrice: 120, orderNumber: newer.orderNumber });
    expect(prices.find((p) => p.seatSizeId === s4040.id)?.unitPrice).toBe(50);
    expect((await physio.get(`/orders/last-prices?supplierId=${s.id}`)).status).toBe(403);
  });
});
