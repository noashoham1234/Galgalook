import type { NestExpressApplication } from '@nestjs/platform-express';
import { RECEIPT_SCAN_MESSAGES, type ChairAdditionView, type PurchaseDocumentFile, type ReceiptSuggestion } from '@galgalook/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs } from '../seed/seed.ts';

/** "סריקת קובץ ההזמנה" (5c, part of "הוספת כיסאות" since 2026-12-07) with the test-only fake reader. */
const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let physio: Awaited<ReturnType<typeof loginAs>>;
let board: Awaited<ReturnType<typeof loginAs>>;

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

beforeAll(async () => {
  app = await createTestApp({ RECEIPT_READER: 'fake' });
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
  board = await loginAs(app, prisma, 'board', 'management');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('reading an order document', () => {
  it('returns models, sizes and quantities with catalog ids (unknown items stay without ids); nothing is written', async () => {
    const res = await physio.post('/receipt-scans', { file: PNG });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const s = res.body as ReceiptSuggestion;
    const tis = await prisma.wheelchairModel.findUniqueOrThrow({ where: { name: 'TIS' } });
    const s4545 = await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 45, depthCm: 45 } });
    expect(s).toMatchObject({ documentDate: '2026-12-01', documentNumber: 'הזמנה 1234' });
    expect(s.lines[0]).toEqual({ description: 'כיסא TIS מידה 45/45', modelId: tis.id, seatSizeId: s4545.id, quantity: 2 });
    expect(s.lines[2]).toMatchObject({ modelId: null, seatSizeId: null });
    expect(JSON.stringify(s)).not.toMatch(/supplier|price/i);
    expect(await prisma.purchaseDocument.count()).toBe(0);
  });

  it('refuses a file that is not really an image / PDF, and lets management read one too (chairs.add, 2026-12-15)', async () => {
    const fake = await physio.post('/receipt-scans', { file: `data:image/png;base64,${Buffer.from('not a png').toString('base64')}` });
    expect(fake.status).toBe(400);
    expect(fake.body.message).toBe(RECEIPT_SCAN_MESSAGES.badFile);
    expect((await board.post('/receipt-scans', { file: PNG })).status).toBe(200);
  });

  it('without a reader: 503 and the setting says it is off (the way is hidden)', async () => {
    const off = await createTestApp();
    try {
      const settings = await request(off.getHttpServer()).get('/api/v1/auth/settings').set('x-galgalook-client', 'web');
      expect(settings.body.receiptReading).toBe(false);
      const agent = await loginAs(off, prisma, 'physio two', 'physiotherapist');
      const res = await agent.post('/receipt-scans', { file: PNG });
      expect(res.status).toBe(503);
      expect(res.body.message).toBe(RECEIPT_SCAN_MESSAGES.off);
    } finally {
      await off.close();
    }
  });

  it('the document is kept with the addition and can be opened (everyone who adds chairs)', async () => {
    const tis = await prisma.wheelchairModel.findUniqueOrThrow({ where: { name: 'TIS' } });
    const s4545 = await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 45, depthCm: 45 } });
    const storage = await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } });
    const res = await physio.post('/wheelchair-additions', {
      idempotencyKey: randomUUID(),
      storageLocationId: storage.id,
      receivedOn: '2026-12-07',
      lines: [{ modelId: tis.id, seatSizeId: s4545.id, quantity: 2 }],
      receiptFile: PNG,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const addition = res.body as ChairAdditionView;
    expect(addition.documentIds).toHaveLength(1);
    const file = await physio.get(`/purchase-documents/${addition.documentIds[0]}`);
    expect((file.body as PurchaseDocumentFile).dataUrl).toBe(PNG);
    expect((await board.get(`/purchase-documents/${addition.documentIds[0]}`)).status).toBe(200);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: addition.id, action: 'wheelchairs.added' } });
    expect(audit.after).toMatchObject({ orderDocument: true });
    expect(JSON.stringify(audit.after)).not.toContain('iVBOR');
  });
});
