import type { NestExpressApplication } from '@nestjs/platform-express';
import { REPAIR_MESSAGES, REPAIR_PHOTO_LIMITS, type OpenRepairItem, type WheelchairDetail } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let physio: Awaited<ReturnType<typeof loginAs>>;
let board: Awaited<ReturnType<typeof loginAs>>;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  await seedDemoData(prisma);
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
  board = await loginAs(app, prisma, 'board', 'management');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

/** A tiny "JPEG": only the signature matters to the server check. */
const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]).toString('base64')}`;
const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]).toString('base64')}`;
/** Says PNG but the bytes are not. */
const fakePng = `data:image/png;base64,${Buffer.from('not an image at all').toString('base64')}`;

const detail = async (id: string) => (await physio.get(`/wheelchairs/${id}`)).body as WheelchairDetail;
const ready = (assigned: boolean) =>
  prisma.wheelchair.findFirstOrThrow({
    where: { lifecycle: 'active', condition: 'ready', assignments: assigned ? { some: { endedAt: null } } : { none: { endedAt: null } } },
    orderBy: { assetNumber: 'asc' },
  });

describe('repairs (Phase 4b)', () => {
  it('demo chairs in repair each have one open repair (in repair ⇔ open repair)', async () => {
    const inRepair = await prisma.wheelchair.count({ where: { condition: 'in_repair', lifecycle: 'active' } });
    expect(inRepair).toBeGreaterThan(0);
    expect(await prisma.repair.count({ where: { closedAt: null } })).toBe(inRepair);
  });

  it('"העברה לתיקון" of an ASSIGNED chair keeps the assignment; "סיום תיקון" makes it ready again; photos and notes kept', async () => {
    const chair = await ready(true);
    const patientId = (await detail(chair.id)).currentAssignment!.patientId;

    const opened = await physio.post(`/wheelchairs/${chair.id}/repairs`, { note: 'בלם שמאלי רופף', photos: [jpeg, png] });
    expect(opened.status, JSON.stringify(opened.body)).toBe(200);
    let d = await detail(chair.id);
    expect(d.status).toBe('in_repair');
    expect(d.currentAssignment?.patientId).toBe(patientId);
    expect(d.repairs[0]).toMatchObject({ faultNote: 'בלם שמאלי רופף', openedBy: 'physio', closedAt: null });
    expect(d.repairs[0]!.photos.map((p) => p.stage)).toEqual(['opened', 'opened']);

    // A photo is served as a data URL, to logged-in users only.
    const photo = await board.get(`/repair-photos/${d.repairs[0]!.photos[0]!.id}`);
    expect(photo.status).toBe(200);
    expect(photo.body.dataUrl).toBe(jpeg);

    // The "תחזוקה" list shows it with its patient and place.
    const list = (await board.get('/repairs')).body as OpenRepairItem[];
    expect(list.find((r) => r.wheelchairId === chair.id)).toMatchObject({ faultNote: 'בלם שמאלי רופף', photoCount: 2, patientDisplayName: expect.any(String) });

    const again = await physio.post(`/wheelchairs/${chair.id}/repairs`, {});
    expect(again.status).toBe(409);
    expect(again.body.message).toBe(REPAIR_MESSAGES.alreadyInRepair);

    const closed = await physio.post(`/wheelchairs/${chair.id}/repairs/close`, { note: 'הוחלף בלם', photos: [jpeg] });
    expect(closed.status).toBe(200);
    d = await detail(chair.id);
    expect(d.status).toBe('assigned');
    expect(d.currentAssignment?.patientId).toBe(patientId);
    expect(d.repairs[0]).toMatchObject({ fixNote: 'הוחלף בלם', closedBy: 'physio' });
    expect(d.repairs[0]!.photos.map((p) => p.stage)).toEqual(['opened', 'opened', 'closed']);
    expect((await physio.post(`/wheelchairs/${chair.id}/repairs/close`, {})).body.message).toBe(REPAIR_MESSAGES.notInRepair);
    expect(await prisma.auditLog.count({ where: { entityId: chair.id, action: { in: ['repair.opened', 'repair.closed'] } } })).toBe(2);
  });

  it('refuses a fake image (file signature), too many photos, and management (nothing written)', async () => {
    const chair = await ready(false);
    const fake = await physio.post(`/wheelchairs/${chair.id}/repairs`, { photos: [jpeg, fakePng] });
    expect(fake.status).toBe(400);
    expect(fake.body.message).toBe(REPAIR_MESSAGES.badPhoto);
    const many = await physio.post(`/wheelchairs/${chair.id}/repairs`, { photos: Array(REPAIR_PHOTO_LIMITS.maxPhotos + 1).fill(jpeg) });
    expect(many.status).toBe(400);
    expect((await board.post(`/wheelchairs/${chair.id}/repairs`, {})).status).toBe(403);
    expect(await prisma.repair.count({ where: { wheelchairId: chair.id } })).toBe(0);
    expect((await detail(chair.id)).status).toBe('available');
  });

  it('a return with "צריך תיקון" opens a repair with the note; "הכיסא תקין" closes an open one', async () => {
    const chair = await ready(true);
    const storage = (await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } })).id;
    const res = await physio.post(`/wheelchairs/${chair.id}/return`, { storageLocationId: storage, condition: 'in_repair', note: 'גלגל קדמי שבור' });
    expect(res.status).toBe(200);
    expect((await detail(chair.id)).repairs[0]).toMatchObject({ faultNote: 'גלגל קדמי שבור', closedAt: null });

    // An assigned chair in repair returned as fine: its repair closes.
    const other = await ready(true);
    await physio.post(`/wheelchairs/${other.id}/repairs`, { note: 'רעש' });
    await physio.post(`/wheelchairs/${other.id}/return`, { storageLocationId: storage, condition: 'ready' });
    const d = await detail(other.id);
    expect(d.status).toBe('available');
    expect(d.repairs[0]?.closedAt).not.toBeNull();
  });

  it('the edit form cannot change the condition (only the repair actions can)', async () => {
    const chair = await ready(false);
    const d = await detail(chair.id);
    const body = {
      modelId: d.wheelchair.modelId,
      seatSizeId: d.wheelchair.seatSizeId,
      condition: 'in_repair',
      storageLocationId: d.wheelchair.storageLocationId,
      manufacturer: '',
      serialNumber: '',
      acquisitionDate: '',
      footrestType: '',
      armrestType: '',
      accessoryIds: d.wheelchair.accessoryIds,
      notes: 'עריכה',
    };
    expect((await physio.put(`/wheelchairs/${chair.id}`, body)).status).toBe(200);
    expect((await detail(chair.id)).status).toBe('available');
    expect(await prisma.repair.count({ where: { wheelchairId: chair.id } })).toBe(0);
  });

  it('the database allows only one open repair per chair', async () => {
    const chair = await ready(false);
    await prisma.repair.create({ data: { wheelchairId: chair.id, openedAt: new Date() } });
    await expect(prisma.repair.create({ data: { wheelchairId: chair.id, openedAt: new Date() } })).rejects.toThrow();
  });
});
