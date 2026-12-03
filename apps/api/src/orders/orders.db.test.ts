import type { NestExpressApplication } from '@nestjs/platform-express';
import { ORDER_MESSAGES, SUPPLIER_MESSAGES, type ChairRequestView, type OrderView, type SupplierView } from '@galgalook/shared';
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
    expect(o.lines.map((l) => [l.modelName, l.seatSizeLabel, l.quantity, l.manufacturer, l.unitPrice])).toEqual([
      ['TIS', '45X45', 3, 'יצרן הדגמה', 1250.5],
      ['ריקליינר', '40X40', 1, null, null],
    ]);
    const asBoard = (await board.get(`/orders/${o.id}`)).body as OrderView;
    expect(asBoard.lines[0]!.unitPrice).toBe(1250.5);
    const second = await order(s.id);
    expect(second.orderNumber).toBe(o.orderNumber + 1);
    expect((await manager.get('/suppliers')).body[0]).toMatchObject({ openOrders: 2, totalOrders: 2 });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: o.id, action: 'order.created' } });
    expect(audit.after).toMatchObject({ lines: ['TIS · 45X45 × 3 · יצרן: יצרן הדגמה · ₪1,250.50', 'ריקליינר · 40X40 × 1'] });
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
        { id: o.lines[0]!.id, modelId: tis.id, seatSizeId: o.lines[0]!.seatSizeId, quantity: 5, manufacturer: 'יצרן הדגמה', unitPrice: 1250.5 },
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
  async function chairRequest() {
    const department = await prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } });
    const patient = await prisma.patient.create({ data: { firstName: `הזמנה ${++counter}`, lastName: 'הדגמה', departmentId: department.id } });
    const { tis, s4545 } = await catalog();
    const res = await physio.post('/chair-requests', { patientId: patient.id, modelId: tis.id, seatSizeId: s4545.id, urgency: 7 });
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
      expect.objectContaining({ id: r.id, status: 'ordered', urgency: 7, modelName: 'TIS', seatSizeLabel: '45X45' }),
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
