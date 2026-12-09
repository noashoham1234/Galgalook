import type { NestExpressApplication } from '@nestjs/platform-express';
import { ACCESSORY_NAME_TAKEN, INSTITUTION_DEFAULTS } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let manager: Awaited<ReturnType<typeof loginAs>>;
let physio: Awaited<ReturnType<typeof loginAs>>;
let board: Awaited<ReturnType<typeof loginAs>>;

/** A real 1×1 PNG (fictional test image). */
const PNG_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
/** A tiny JPEG header is enough for the signature check. */
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]).toString('base64')}`;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  await seedDemoData(prisma);
  manager = await loginAs(app, prisma, 'manager', 'physio_manager');
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
  board = await loginAs(app, prisma, 'board', 'management');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const settingsBody = (over: Record<string, unknown> = {}) => ({
  name: 'בית אבות הדגמה',
  stripColor: '#A9B7A0',
  departmentColor: '#8b1a1a',
  ...over,
});

describe('institution settings ("הגדרות מוסד")', () => {
  it('starts empty with the sample colors; everyone logged in reads it; the physio manager and management save', async () => {
    const empty = await physio.get('/settings/institution');
    expect(empty.body).toEqual({
      name: null,
      logo: null,
      background: null,
      backgroundMode: 'none',
      backgroundColor: null,
      stripColor: INSTITUTION_DEFAULTS.stripColor,
      departmentColor: INSTITUTION_DEFAULTS.departmentColor,
      maintenanceFormUrl: null,
      accessibilityCoordinator: { name: null, phone: null, email: null },
      updatedAt: null,
    });
    expect((await physio.put('/settings/institution', settingsBody())).status).toBe(403);
    // Management may change the settings too (2026-12-02); the manager saves again below.
    expect((await board.put('/settings/institution', settingsBody())).status).toBe(200);

    const saved = await manager.put('/settings/institution', settingsBody({ logo: PNG_1PX, background: JPEG }));
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ name: 'בית אבות הדגמה', logo: PNG_1PX, background: JPEG, stripColor: '#a9b7a0' });
    expect((await board.get('/settings/institution')).body.logo).toBe(PNG_1PX);

    // Missing image = keep; null = remove.
    const kept = await manager.put('/settings/institution', settingsBody({ name: '', background: null }));
    expect(kept.body).toMatchObject({ name: null, logo: PNG_1PX, background: null });

    const audit = await prisma.auditLog.findMany({ where: { action: 'settings.updated' }, orderBy: { at: 'asc' } });
    // management's save, then the manager's two.
    expect(audit).toHaveLength(3);
    expect(audit[1]!.after).toMatchObject({ logo: 'replaced', background: 'replaced' });
    expect(audit[2]!.after).toMatchObject({ name: null, background: 'removed' });
    expect(JSON.stringify(audit)).not.toContain('iVBOR'); // no image bytes in the log
  });

  it('refuses a file that is not really PNG/JPG, a too-large image and bad colors – in Hebrew', async () => {
    const fake = `data:image/png;base64,${Buffer.from('not an image at all').toString('base64')}`;
    const bad = await manager.put('/settings/institution', settingsBody({ logo: fake }));
    expect(bad.status).toBe(400);
    expect(bad.body.errors).toContainEqual({ path: 'logo', message: 'הקובץ אינו תמונת PNG או JPG תקינה.' });

    const gif = await manager.put('/settings/institution', settingsBody({ logo: 'data:image/gif;base64,R0lGOD==' }));
    expect(gif.body.errors).toContainEqual({ path: 'logo', message: 'יש לבחור תמונה מסוג PNG או JPG' });

    const big = `data:image/png;base64,${Buffer.alloc(1_100_000, 1).toString('base64')}`;
    const tooBig = await manager.put('/settings/institution', settingsBody({ logo: big }));
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.errors).toContainEqual({ path: 'logo', message: 'התמונה גדולה מדי (עד 1 MB)' });

    const color = await manager.put('/settings/institution', settingsBody({ stripColor: 'green' }));
    expect(color.body.errors).toContainEqual({ path: 'stripColor', message: 'יש לבחור צבע' });
  });
});

describe('accessories catalog ("ציוד נלווה")', () => {
  it('starts with "כרית ויסקואלסטית"; the physio manager (and a physiotherapist) adds, renames and deactivates; names unique', async () => {
    const list = await physio.get('/accessories');
    expect(list.body.map((a: { name: string }) => a.name)).toContain('כרית ויסקואלסטית');

    // A physiotherapist may edit the list too (2026-12-02); management may not.
    expect((await physio.post('/accessories', { name: 'משענת רגליים בדיקה' })).status).toBe(201);
    expect((await board.post('/accessories', { name: 'משענת ראש מרופדת' })).status).toBe(403);
    const added = await manager.post('/accessories', { name: 'משענת ראש מרופדת' });
    expect(added.status).toBe(201);
    const row = added.body.find((a: { name: string }) => a.name === 'משענת ראש מרופדת');
    expect(row).toMatchObject({ active: true, patients: 0 });

    const dup = await manager.post('/accessories', { name: 'כרית ויסקואלסטית' });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toBe(ACCESSORY_NAME_TAKEN);

    await manager.patch(`/accessories/${row.id}`, { name: 'משענת ראש' }).expect(409); // a demo accessory has that name
    await manager.patch(`/accessories/${row.id}`, { name: 'משענת ראש רכה' }).expect(200);
    await manager.patch(`/accessories/${row.id}`, { active: false }).expect(200);
    // Deactivated: not offered in the chair form (catalogs), still listed here.
    expect((await physio.get('/catalogs')).body.accessories.some((a: { id: string }) => a.id === row.id)).toBe(false);
    expect((await physio.get('/accessories')).body.find((a: { id: string }) => a.id === row.id)).toMatchObject({ name: 'משענת ראש רכה', active: false });
    expect(await prisma.auditLog.count({ where: { action: { in: ['accessory.created', 'accessory.updated'] } } })).toBe(4);
    expect((await manager.patch('/accessories/00000000-0000-0000-0000-000000000000', { active: true })).status).toBe(404);
  });
});

describe('English names and name-label data', () => {
  it('saves the optional English name; the label data has the English name in capitals and the chair accessories', async () => {
    const patient = await prisma.patient.findFirstOrThrow({
      where: { assignments: { some: { endedAt: null, wheelchair: { accessories: { some: {} } } } } },
      include: { department: true, assignments: { where: { endedAt: null }, include: { wheelchair: { include: { accessories: { include: { accessoryType: true } } } } } } },
    });
    const body = {
      firstName: patient.firstName,
      lastName: patient.lastName,
      firstNameEn: 'Noa',
      lastNameEn: 'Hadgama',
      departmentId: patient.departmentId,
      active: true,
    };
    const saved = await physio.put(`/patients/${patient.id}`, body);
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ firstNameEn: 'Noa', lastNameEn: 'Hadgama' });
    expect((await physio.put(`/patients/${patient.id}`, { ...body, firstNameEn: 'נועה' })).status).toBe(400);

    const other = await prisma.patient.findFirstOrThrow({ where: { id: { not: patient.id } } });
    await prisma.patient.update({ where: { id: other.id }, data: { firstNameEn: null, lastNameEn: null } });
    const labels = await physio.post('/patients/name-labels', { ids: [patient.id, other.id, 'nope'] });
    expect(labels.status).toBe(200);
    expect(labels.body).toHaveLength(2);
    const mine = labels.body.find((l: { id: string }) => l.id === patient.id);
    expect(mine).toEqual({
      id: patient.id,
      firstName: patient.firstName,
      lastName: patient.lastName,
      firstNameEn: 'Noa',
      lastNameEn: 'Hadgama',
      displayName: `${patient.lastName} ${patient.firstName}`,
      departmentName: patient.department.name,
      englishName: 'HADGAMA NOA',
      firstNameEnAuto: false,
      lastNameEnAuto: false,
      accessories: patient.assignments[0]!.wheelchair.accessories.map((a) => a.accessoryType.name).sort((a, b) => a.localeCompare(b, 'he')),
    });
    expect(labels.body.find((l: { id: string }) => l.id === other.id).englishName).toBeNull();
    expect((await board.post('/patients/name-labels', { ids: [patient.id] })).status).toBe(403);
  });
});
