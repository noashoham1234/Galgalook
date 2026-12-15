import type { NestExpressApplication } from '@nestjs/platform-express';
import { chairQrLink, STOCKTAKE_MESSAGES, whereaboutsText, type StocktakeCountResult, type StocktakeDetail, type StocktakeListItem } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';

/** Phase 5d: stocktakes. */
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
  await seedDemoData(prisma);
  manager = await loginAs(app, prisma, 'manager', 'physio_manager');
  board = await loginAs(app, prisma, 'board', 'management');
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const storage = (name = 'מחסן מבואה') => prisma.location.findUniqueOrThrow({ where: { name } });
/** Chairs stored (unassigned, active) in a storage room. */
const storedIn = (locationId: string) =>
  prisma.wheelchair.findMany({ where: { lifecycle: 'active', storageLocationId: locationId, assignments: { none: { endedAt: null } } }, orderBy: { assetNumber: 'asc' } });

async function openFor(locationId: string | null, agent = manager) {
  const res = await agent.post('/stocktakes', { locationId, note: 'ספירה לבדיקה' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as StocktakeDetail;
}

describe('stocktakes', () => {
  it('opening fixes the expected chairs of the place; scan / code / tick count them; another place = elsewhere; unknown barcodes are kept', async () => {
    const room = await storage();
    const chairs = await storedIn(room.id);
    expect(chairs.length).toBeGreaterThan(2);
    const s = await openFor(room.id);
    expect(s.summary).toMatchObject({ expected: chairs.length, notCounted: chairs.length, here: 0 });
    expect(s.items.every((i) => i.result === 'not_counted' && i.expectedPlace === 'מחסן מבואה')).toBe(true);

    // A scan of the label link (any host), a typed code, a tick – by a physiotherapist too.
    const scan = await physio.post(`/stocktakes/${s.id}/count`, { scannedText: chairQrLink('https://elsewhere.example', chairs[0]!.qrToken) });
    expect(scan.status, JSON.stringify(scan.body)).toBe(200);
    expect((scan.body as StocktakeCountResult).item.result).toBe('here');
    expect((await physio.post(`/stocktakes/${s.id}/count`, { code: `WC-${chairs[1]!.assetNumber}` })).body.item.result).toBe('here');
    expect((await manager.post(`/stocktakes/${s.id}/count`, { wheelchairId: chairs[2]!.id })).body.item.result).toBe('here');
    // Management does not see stocktakes at all (2026-12-15).
    expect((await board.post(`/stocktakes/${s.id}/count`, { wheelchairId: chairs[3]!.id })).status).toBe(403);
    expect((await board.get('/stocktakes')).status).toBe(403);
    // The same chair again = a repeat.
    const again = (await physio.post(`/stocktakes/${s.id}/count`, { code: `${chairs[1]!.assetNumber}` })).body as StocktakeCountResult;
    expect(again.repeat).toBe(true);

    // A chair the system has elsewhere (assigned to a patient).
    const assigned = await prisma.wheelchair.findFirstOrThrow({ where: { lifecycle: 'active', assignments: { some: { endedAt: null } } } });
    const elsewhere = (await physio.post(`/stocktakes/${s.id}/count`, { wheelchairId: assigned.id })).body as StocktakeCountResult;
    expect(elsewhere.item).toMatchObject({ result: 'elsewhere', expectedPlace: null, foundPlace: 'מחסן מבואה' });

    // A barcode that is not a chair label – kept once, for checking.
    const unknown = (await physio.post(`/stocktakes/${s.id}/count`, { scannedText: 'https://shop.example/product/123' })).body as StocktakeCountResult;
    expect(unknown.item).toMatchObject({ result: 'unknown', chair: null, scannedText: 'https://shop.example/product/123' });
    expect((await physio.post(`/stocktakes/${s.id}/count`, { scannedText: 'https://shop.example/product/123' })).body.repeat).toBe(true);
    // A typed code that does not exist is an error, not an unknown barcode.
    expect((await physio.post(`/stocktakes/${s.id}/count`, { code: 'WC-99999' })).status).toBe(400);

    const summary = unknown.summary;
    expect(summary).toMatchObject({ here: 3, elsewhere: 1, unknown: 1, notCounted: chairs.length - 3 });
    // Untick a mistake.
    const undone = (await manager.post(`/stocktakes/${s.id}/uncount`, { wheelchairId: chairs[2]!.id })).body as StocktakeCountResult;
    expect(undone.item.result).toBe('not_counted');
    expect((await manager.post(`/stocktakes/${s.id}/uncount`, { wheelchairId: assigned.id })).status).toBe(409);
  });

  it('closing keeps the summary; nothing about the chairs changes; a closed stocktake takes no more counts', async () => {
    const room = await storage();
    const chairs = await storedIn(room.id);
    const before = await prisma.wheelchair.findMany({ orderBy: { id: 'asc' }, select: { id: true, condition: true, lifecycle: true, storageLocationId: true, updatedAt: true } });
    const s = await openFor(room.id);
    await physio.post(`/stocktakes/${s.id}/count`, { wheelchairId: chairs[0]!.id });
    expect((await physio.post(`/stocktakes/${s.id}/close`, {})).status).toBe(403);
    const closed = await manager.post(`/stocktakes/${s.id}/close`, { note: 'נבדק' });
    expect(closed.status).toBe(200);
    expect(closed.body).toMatchObject({ closedBy: 'manager', closeNote: 'נבדק', summary: { here: 1, notCounted: chairs.length - 1 } });
    const after = await prisma.wheelchair.findMany({ orderBy: { id: 'asc' }, select: { id: true, condition: true, lifecycle: true, storageLocationId: true, updatedAt: true } });
    expect(after).toEqual(before);
    const late = await physio.post(`/stocktakes/${s.id}/count`, { wheelchairId: chairs[1]!.id });
    expect(late.status).toBe(409);
    expect(late.body.message).toBe(STOCKTAKE_MESSAGES.closed);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: s.id, action: 'stocktake.closed' } });
    expect(audit.after).toMatchObject({ here: 1, notCounted: chairs.length - 1 });
    const list = (await physio.get('/stocktakes')).body as StocktakeListItem[];
    expect(list[0]!.closedAt).not.toBeNull();
  });

  it('the whole institution: every active chair expected in its place; counting needs the place counted now', async () => {
    const s = await openFor(null);
    expect(s.place).toBeNull();
    expect(s.summary.expected).toBe(await prisma.wheelchair.count({ where: { lifecycle: 'active' } }));
    const room = await storage('מחסן פיזיותרפיה');
    const [chair] = await storedIn(room.id);
    const noPlace = await physio.post(`/stocktakes/${s.id}/count`, { wheelchairId: chair!.id });
    expect(noPlace.status).toBe(400);
    expect(noPlace.body.message).toBe(STOCKTAKE_MESSAGES.countPlaceMissing);
    expect((await physio.post(`/stocktakes/${s.id}/count`, { wheelchairId: chair!.id, locationId: room.id })).body.item.result).toBe('here');
    const other = await storage('מחסן מבואה');
    const moved = (await physio.post(`/stocktakes/${s.id}/count`, { wheelchairId: chair!.id, locationId: other.id })).body as StocktakeCountResult;
    expect(moved.item).toMatchObject({ result: 'elsewhere', expectedPlace: 'מחסן פיזיותרפיה', foundPlace: 'מחסן מבואה' });
  });

  it('one open stocktake per place; physiotherapists count but do not open; SQL keeps one row per chair', async () => {
    const room = await storage();
    expect((await physio.post('/stocktakes', { locationId: room.id })).status).toBe(403);
    const s = await openFor(room.id);
    const dup = await manager.post('/stocktakes', { locationId: room.id });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toBe(STOCKTAKE_MESSAGES.alreadyOpen);
    // Another place is fine at the same time.
    await openFor((await storage('מחסן קומת כניסה')).id);
    const [chair] = await storedIn(room.id);
    await expect(prisma.stocktakeItem.create({ data: { stocktakeId: s.id, wheelchairId: chair!.id, expectedLocationId: room.id } })).rejects.toThrow();
  });
});

describe('finding chairs (2026-12-08)', () => {
  it('each chair not scanned / found elsewhere shows where the system says it is now and its last move', async () => {
    // A department: its chairs are assigned to patients ("של [patient]").
    const sapir = await prisma.location.findUniqueOrThrow({ where: { name: 'ספיר' } });
    const s = await openFor(sapir.id);
    const detail = (await manager.get(`/stocktakes/${s.id}`)).body as StocktakeDetail;
    const item = detail.items.find((i) => i.result === 'not_counted')!;
    expect(item.system).toMatchObject({ patient: { displayName: expect.any(String), departmentName: 'ספיר' }, placeName: 'ספיר' });
    expect(item.system!.lastMove).toMatchObject({ at: expect.any(String), toName: expect.any(String) });
    expect(whereaboutsText(item.system!)).toMatch(/^של .+ · מחלקת ספיר$/);

    // A free chair from a storage room counted here = elsewhere, with "פנוי ב…".
    const room = await storage();
    const free = (await storedIn(room.id))[0]!;
    expect((await manager.post(`/stocktakes/${s.id}/count`, { wheelchairId: free.id })).body.item.result).toBe('elsewhere');
    const elsewhere = ((await manager.get(`/stocktakes/${s.id}`)).body as StocktakeDetail).items.find((i) => i.chair?.id === free.id)!;
    expect(whereaboutsText(elsewhere.system!)).toBe('פנוי במחסן מבואה');
  });
});
