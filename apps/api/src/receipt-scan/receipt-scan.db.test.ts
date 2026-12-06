import type { NestExpressApplication } from '@nestjs/platform-express';
import { RECEIPT_SCAN_MESSAGES, type OrderView, type PurchaseDocumentFile, type ReceiptSuggestion, type ReceiptView, type SupplierView } from '@galgalook/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs } from '../seed/seed.ts';

/** Phase 5c: "צילום קבלה" with the test-only fake reader; the file kept with the order / receiving. */
const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let manager: Awaited<ReturnType<typeof loginAs>>;
let physio: Awaited<ReturnType<typeof loginAs>>;

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

beforeAll(async () => {
  app = await createTestApp({ RECEIPT_READER: 'fake' });
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  manager = await loginAs(app, prisma, 'manager', 'physio_manager');
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const catalog = async () => ({
  tis: await prisma.wheelchairModel.findUniqueOrThrow({ where: { name: 'TIS' } }),
  s4545: await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 45, depthCm: 45 } }),
  storage: await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } }),
});

describe('reading a receipt', () => {
  it('returns a suggestion with catalog ids (unknown items stay without ids); the supplier is matched by name; nothing is written', async () => {
    const supplierName = 'ספק קבלה הדגמה';
    await manager.post('/suppliers', { name: supplierName });
    const supplier = await prisma.supplier.findFirstOrThrow({ where: { name: supplierName } });
    const res = await manager.post('/receipt-scans', { file: PNG });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const s = res.body as ReceiptSuggestion;
    const { tis, s4545 } = await catalog();
    expect(s).toMatchObject({ supplierId: supplier.id, supplierName, documentDate: '2026-12-01' });
    expect(s.lines[0]).toEqual({ description: 'כיסא TIS מידה 45/45', modelId: tis.id, seatSizeId: s4545.id, quantity: 2, unitPrice: 950 });
    expect(s.lines[2]).toMatchObject({ modelId: null, seatSizeId: null });
    expect(await prisma.purchaseDocument.count()).toBe(0);
    expect(await prisma.order.count()).toBe(0);
  });

  it('refuses a file that is not really an image / PDF, and physiotherapists', async () => {
    const fake = await manager.post('/receipt-scans', { file: `data:image/png;base64,${Buffer.from('not a png').toString('base64')}` });
    expect(fake.status).toBe(400);
    expect(fake.body.message).toBe(RECEIPT_SCAN_MESSAGES.badFile);
    expect((await physio.post('/receipt-scans', { file: PNG })).status).toBe(403);
  });

  it('without a reader: 503 and the setting says it is off (the button is hidden)', async () => {
    const off = await createTestApp();
    try {
      const settings = await request(off.getHttpServer()).get('/api/v1/auth/settings').set('x-galgalook-client', 'web');
      expect(settings.body.receiptReading).toBe(false);
      const agent = await loginAs(off, prisma, 'manager two', 'physio_manager');
      const res = await agent.post('/receipt-scans', { file: PNG });
      expect(res.status).toBe(503);
      expect(res.body.message).toBe(RECEIPT_SCAN_MESSAGES.off);
    } finally {
      await off.close();
    }
    const on = await request(app.getHttpServer()).get('/api/v1/auth/settings').set('x-galgalook-client', 'web');
    expect(on.body.receiptReading).toBe(true);
  });
});

describe('the receipt kept with an order / a receiving', () => {
  it('saved with the order (added on edit, never replaced), served to managers only, audited as a yes / no', async () => {
    const { tis, s4545 } = await catalog();
    const supplier = ((await manager.post('/suppliers', { name: 'ספק קובץ' })).body as SupplierView[])[0]!;
    const body = { supplierId: supplier.id, orderedOn: '2026-12-01', lines: [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 2 }] };
    const created = await manager.post('/orders', { ...body, receiptFile: PNG });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const order = created.body as OrderView;
    expect(order.documents).toEqual([expect.objectContaining({ mimeType: 'image/png', receiptNumber: null })]);
    await manager.put(`/orders/${order.id}`, { ...body, receiptFile: PNG });
    const edited = (await manager.get(`/orders/${order.id}`)).body as OrderView;
    expect(edited.documents).toHaveLength(2);

    const file = await manager.get(`/purchase-documents/${order.documents[0]!.id}`);
    expect((file.body as PurchaseDocumentFile).dataUrl).toBe(PNG);
    expect((await physio.get(`/purchase-documents/${order.documents[0]!.id}`)).status).toBe(403);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: order.id, action: 'order.created' } });
    expect(audit.after).toMatchObject({ receiptFile: true });
    expect(JSON.stringify(audit.after)).not.toContain('iVBOR');

    // A fake file never creates the order.
    const bad = await manager.post('/orders', { ...body, receiptFile: `data:image/png;base64,${Buffer.from('x').toString('base64')}` });
    expect(bad.status).toBe(400);
    expect(await prisma.order.count()).toBe(1);
  });

  it('saved with a receiving (with or without an order); the order page lists it with the receiving number', async () => {
    const { tis, s4545, storage } = await catalog();
    const supplier = ((await manager.post('/suppliers', { name: 'ספק קליטה' })).body as SupplierView[])[0]!;
    const order = (await manager.post('/orders', { supplierId: supplier.id, orderedOn: '2026-12-01', lines: [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 2 }] }))
      .body as OrderView;
    const receipt = await manager.post('/receipts', {
      source: 'order',
      idempotencyKey: randomUUID(),
      orderId: order.id,
      storageLocationId: storage.id,
      receivedOn: '2026-12-02',
      lines: [{ orderLineId: order.lines[0]!.id, quantity: 2 }],
      receiptFile: PNG,
    });
    expect(receipt.status, JSON.stringify(receipt.body)).toBe(201);
    expect((receipt.body as ReceiptView).documentIds).toHaveLength(1);
    const after = (await manager.get(`/orders/${order.id}`)).body as OrderView;
    expect(after.documents).toEqual([expect.objectContaining({ receiptNumber: (receipt.body as ReceiptView).receiptNumber })]);

    const donation = await manager.post('/receipts', {
      source: 'donation',
      idempotencyKey: randomUUID(),
      modelId: tis.id,
      seatSizeId: s4545.id,
      quantity: 1,
      storageLocationId: storage.id,
      receivedOn: '2026-12-02',
      receiptFile: PNG,
    });
    expect((donation.body as ReceiptView).documentIds).toHaveLength(1);
    expect(await prisma.purchaseDocument.count()).toBe(2);
  });
});
