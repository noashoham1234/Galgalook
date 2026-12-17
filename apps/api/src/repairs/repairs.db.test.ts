import type { NestExpressApplication } from '@nestjs/platform-express';
import { REPAIR_MESSAGES, type OpenRepairItem, type WheelchairDetail } from '@galgalook/shared';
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

const detail = async (id: string) => (await physio.get(`/wheelchairs/${id}`)).body as WheelchairDetail;
const ready = (assigned: boolean) =>
  prisma.wheelchair.findFirstOrThrow({
    where: { lifecycle: 'active', condition: 'ready', assignments: assigned ? { some: { endedAt: null } } : { none: { endedAt: null } } },
    orderBy: { assetNumber: 'asc' },
  });

describe('repairs (Phase 4b, simplified in 4R-d)', () => {
  it('demo chairs in repair each have one open repair (in repair ⇔ open repair)', async () => {
    const inRepair = await prisma.wheelchair.count({ where: { condition: 'in_repair', lifecycle: 'active' } });
    expect(inRepair).toBeGreaterThan(0);
    expect(await prisma.repair.count({ where: { closedAt: null } })).toBe(inRepair);
  });

  it('"שליחה לתיקון" of an ASSIGNED chair keeps the assignment; "חזר מתיקון" makes it ready again (4R-d: a note, no photos)', async () => {
    const chair = await ready(true);
    const patientId = (await detail(chair.id)).currentAssignment!.patientId;

    const opened = await physio.post(`/wheelchairs/${chair.id}/repairs`, { note: 'בלם שמאלי רופף' });
    expect(opened.status, JSON.stringify(opened.body)).toBe(200);
    let d = await detail(chair.id);
    expect(d.status).toBe('in_repair');
    expect(d.currentAssignment?.patientId).toBe(patientId);
    expect(d.repairs[0]).toEqual({ id: expect.any(String), openedAt: expect.any(String), openedBy: 'physio', faultNote: 'בלם שמאלי רופף', closedAt: null, closedBy: null });

    // The "תחזוקה" list shows it with its patient and place – not to "מנהל/ת מוסד" (2026-12-17).
    expect((await board.get('/repairs')).status).toBe(403);
    const list = (await physio.get('/repairs')).body as OpenRepairItem[];
    expect(list.find((r) => r.wheelchairId === chair.id)).toMatchObject({ faultNote: 'בלם שמאלי רופף', patientDisplayName: expect.any(String) });
    // No photo endpoint any more (old photos stay in the database, unseen).
    expect((await board.get('/repair-photos/00000000-0000-0000-0000-000000000000')).status).toBe(404);

    const again = await physio.post(`/wheelchairs/${chair.id}/repairs`, {});
    expect(again.status).toBe(409);
    expect(again.body.message).toBe(REPAIR_MESSAGES.alreadyInRepair);

    const closed = await physio.post(`/wheelchairs/${chair.id}/repairs/close`, {});
    expect(closed.status).toBe(200);
    d = await detail(chair.id);
    expect(d.status).toBe('assigned');
    expect(d.currentAssignment?.patientId).toBe(patientId);
    expect(d.repairs[0]).toMatchObject({ closedBy: 'physio' });
    expect((await physio.post(`/wheelchairs/${chair.id}/repairs/close`, {})).body.message).toBe(REPAIR_MESSAGES.notInRepair);
    expect(await prisma.auditLog.count({ where: { entityId: chair.id, action: { in: ['repair.opened', 'repair.closed'] } } })).toBe(2);
  });

  it('management cannot send a chair to repair (nothing written)', async () => {
    const chair = await ready(false);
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

describe('"ביטול" right after "שליחה לתיקון" (2026-12-06)', () => {
  it('the same person, at once: the chair is ready again, the repair is hidden from the history (kept, cancelled), audited', async () => {
    const chair = await ready(false);
    const sent = await physio.post(`/wheelchairs/${chair.id}/repairs`, {});
    expect(sent.status).toBe(200);
    const undo = await physio.post(`/wheelchairs/${chair.id}/repairs/${sent.body.repairId}/undo`);
    expect(undo.status, JSON.stringify(undo.body)).toBe(200);
    const d = await detail(chair.id);
    expect(d.status).toBe('available');
    expect(d.repairs.find((r) => r.id === sent.body.repairId)).toBeUndefined();
    const row = await prisma.repair.findUniqueOrThrow({ where: { id: sent.body.repairId } });
    expect(row.cancelledAt).not.toBeNull();
    expect(row.closedAt).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { entityId: chair.id, action: 'repair.undone' } })).toBe(1);
    // It can be sent again afterwards.
    expect((await physio.post(`/wheelchairs/${chair.id}/repairs`, {})).status).toBe(200);
  });

  it('refused: someone else, an old repair, an already closed one', async () => {
    const chair = await ready(false);
    const sent = await physio.post(`/wheelchairs/${chair.id}/repairs`, {});
    const manager = await loginAs(app, prisma, 'manager', 'physio_manager');
    expect((await manager.post(`/wheelchairs/${chair.id}/repairs/${sent.body.repairId}/undo`)).status).toBe(409);
    await prisma.repair.update({ where: { id: sent.body.repairId }, data: { openedAt: new Date(Date.now() - 5 * 60_000) } });
    const late = await physio.post(`/wheelchairs/${chair.id}/repairs/${sent.body.repairId}/undo`);
    expect(late.status).toBe(409);
    expect((await detail(chair.id)).status).toBe('in_repair');
    await physio.post(`/wheelchairs/${chair.id}/repairs/close`, {});
    expect((await physio.post(`/wheelchairs/${chair.id}/repairs/${sent.body.repairId}/undo`)).status).toBe(409);
  });

  it('SQL: a cancelled repair must be closed', async () => {
    const chair = await ready(false);
    const sent = await physio.post(`/wheelchairs/${chair.id}/repairs`, {});
    await expect(prisma.repair.update({ where: { id: sent.body.repairId }, data: { cancelledAt: new Date() } })).rejects.toThrow();
  });
});
