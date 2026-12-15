import type { NestExpressApplication } from '@nestjs/platform-express';
import { DUPLICATE_SERIAL_CODE, REPEAT_FILE_CODE, type ChairImportResult, type WheelchairDetail } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs } from '../seed/seed.ts';

/** Phase 5e: chairs imported from a CSV file. */
const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let manager: Awaited<ReturnType<typeof loginAs>>;
let physio: Awaited<ReturnType<typeof loginAs>>;

beforeAll(async () => {
  app = await createTestApp();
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

async function rows() {
  const tis = await prisma.wheelchairModel.findUniqueOrThrow({ where: { name: 'TIS' } });
  const size = await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 45, depthCm: 40 } });
  const room = await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } });
  const base = { modelId: tis.id, seatSizeId: size.id, storageLocationId: room.id };
  return [
    { line: 2, ...base, manufacturer: 'יצרן הדגמה', serialNumber: 'SN-1', acquisitionDate: '2024-12-31', notes: '' },
    { line: 3, ...base, serialNumber: '', acquisitionDate: null },
  ];
}

describe('chair imports', () => {
  it('creates the chairs (codes in file order, storage room, date, history), audited', async () => {
    const res = await manager.post('/wheelchair-imports', { fileName: 'כיסאות.csv', rows: await rows() });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const result = res.body as ChairImportResult;
    expect(result.chairs.map((c) => c.line)).toEqual([2, 3]);
    expect(result.chairs[1]!.assetNumber).toBe(result.chairs[0]!.assetNumber + 1);
    const first = (await physio.get(`/wheelchairs/${result.chairs[0]!.id}`)).body as WheelchairDetail;
    expect(first.status).toBe('available');
    expect(first.wheelchair).toMatchObject({ manufacturer: 'יצרן הדגמה', serialNumber: 'SN-1', acquisitionDate: '2024-12-31' });
    expect(first.locationHistory[0]).toMatchObject({ toLocationName: 'מחסן מבואה', reason: 'קליטה למלאי' });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'wheelchairs.imported' } });
    expect(audit.after).toMatchObject({ fileName: 'כיסאות.csv', count: 2 });
  });

  it('duplicate checks need a confirmation: the same file again, a serial number that exists or repeats', async () => {
    const data = await rows();
    await manager.post('/wheelchair-imports', { fileName: 'a.csv', rows: data });
    const again = await manager.post('/wheelchair-imports', { fileName: 'a.csv', rows: data });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe(REPEAT_FILE_CODE);
    expect(again.body.message).toContain('כבר יובא');
    // Confirmed: the file again, then its serial numbers exist.
    const serial = await manager.post('/wheelchair-imports', { fileName: 'a.csv', rows: data, allowRepeatFile: true });
    expect(serial.status).toBe(409);
    expect(serial.body.code).toBe(DUPLICATE_SERIAL_CODE);
    expect(serial.body.message).toContain('SN-1 כבר קיים בכיסא');
    expect(await prisma.wheelchair.count()).toBe(2);
    const twice = await manager.post('/wheelchair-imports', { fileName: 'b.csv', rows: [{ ...data[0]!, serialNumber: 'X-9' }, { ...data[1]!, serialNumber: 'x-9' }] });
    expect(twice.body.message).toContain('מופיע פעמיים (שורות 2 ו-3)');
    expect((await manager.post('/wheelchair-imports', { fileName: 'a.csv', rows: data, allowRepeatFile: true, allowDuplicateSerials: true })).status).toBe(201);
    expect(await prisma.wheelchair.count()).toBe(4);
  });

  it('a wrong row is refused with its line (nothing created); management may import too (chairs.add, 2026-12-15)', async () => {
    const data = await rows();
    const dept = await prisma.location.findFirstOrThrow({ where: { type: 'department' } });
    const res = await manager.post('/wheelchair-imports', { fileName: 'c.csv', rows: [data[0], { ...data[1]!, storageLocationId: dept.id }] });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('שורה 3: מחסן לא מוכר');
    expect(await prisma.wheelchair.count()).toBe(0);
    const board = await loginAs(app, prisma, 'board', 'management');
    expect((await board.post('/wheelchair-imports', { fileName: 'c.csv', rows: data })).status).toBe(201);
  });
});
