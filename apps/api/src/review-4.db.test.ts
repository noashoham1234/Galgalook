import type { NestExpressApplication } from '@nestjs/platform-express';
import type { InstitutionSettings, ManagedUser, PatientListItem, WheelchairListItem } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../test/db.ts';
import { createPrismaClient } from './prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from './seed/seed.ts';

/** Changes after the Phase 4 review (2026-12-01): "המחלקות שלי", automatic name suggestions, label background. */
const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let manager: Awaited<ReturnType<typeof loginAs>>;
let physio: Awaited<ReturnType<typeof loginAs>>;

/** A real 1×1 PNG (fictional test image). */
const PNG_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  await seedDemoData(prisma);
  manager = await loginAs(app, prisma, 'manager', 'physio_manager');
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const department = (name: string) => prisma.department.findUniqueOrThrow({ where: { name } });

describe('"המחלקות שלי" of a physiotherapist', () => {
  it('the manager sets them (audited, active departments only); /auth/me returns them', async () => {
    const sapir = await department('ספיר');
    const ruby = await department('אודם');
    const res = await manager.patch(`/users/${physio.user.id}`, { departmentIds: [sapir.id, ruby.id, sapir.id] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as ManagedUser).departmentIds.sort()).toEqual([sapir.id, ruby.id].sort());
    expect((await physio.get('/auth/me')).body.departmentIds.sort()).toEqual([sapir.id, ruby.id].sort());
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'user.updated', targetUserId: physio.user.id }, orderBy: { at: 'desc' } });
    expect(audit.after).toMatchObject({ departments: expect.arrayContaining(['ספיר', 'אודם']) });

    expect((await manager.patch(`/users/${physio.user.id}`, { departmentIds: ['00000000-0000-0000-0000-000000000000'] })).status).toBe(400);
    const cleared = await manager.patch(`/users/${physio.user.id}`, { departmentIds: [] });
    expect((cleared.body as ManagedUser).departmentIds).toEqual([]);
    // A physiotherapist cannot set them (user management only).
    expect((await physio.patch(`/users/${physio.user.id}`, { departmentIds: [sapir.id] })).status).toBe(403);
  });

  it('chairs: "dept" hides chairs of patients in other departments; storage-room chairs stay', async () => {
    const sapir = await department('ספיר');
    const all = (await physio.get('/wheelchairs?pageSize=100')).body.items as WheelchairListItem[];
    const mine = (await physio.get(`/wheelchairs?pageSize=100&dept=${sapir.id}`)).body.items as WheelchairListItem[];
    expect(mine.length).toBeLessThan(all.length);
    for (const c of mine) if (c.patient) expect(c.patient.departmentName).toBe('ספיר');
    const storage = all.filter((c) => !c.patient && c.status !== 'retired');
    expect(storage.every((c) => mine.some((m) => m.id === c.id))).toBe(true);
    expect(mine.some((c) => c.patient?.departmentName === 'ספיר')).toBe(true);
  });

  it('patients: "mine" lists only patients of those departments', async () => {
    const sapir = await department('ספיר');
    const ruby = await department('אודם');
    const list = (await physio.get(`/patients?mine=${sapir.id}&mine=${ruby.id}`)).body as PatientListItem[];
    expect(list.length).toBeGreaterThan(0);
    expect(new Set(list.map((p) => p.departmentName))).toEqual(new Set(['ספיר', 'אודם']));
  });
});

describe('automatic name suggestions', () => {
  it('the form saves which parts were suggested; a part saved from the label screen becomes checked; the label data lists them', async () => {
    const sapir = await department('ספיר');
    const created = await physio.post('/patients', {
      firstName: 'נועה',
      lastName: 'חדשה',
      firstNameEn: 'Noa',
      lastNameEn: 'Hadasha',
      departmentId: sapir.id,
      active: true,
      nameAuto: { firstName: false, lastName: false, firstNameEn: true, lastNameEn: true },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = (created.body as PatientListItem).id;
    expect((created.body as PatientListItem).nameAuto).toEqual({ firstName: false, lastName: false, firstNameEn: true, lastNameEn: true });

    const label = (await physio.post('/patients/name-labels', { ids: [id] })).body[0];
    expect(label).toMatchObject({ englishName: 'HADASHA NOA', firstNameEnAuto: true, lastNameEnAuto: true });

    // "שמירה למטופל/ת" on the print screen: the parts sent were checked.
    const saved = await physio.patch(`/patients/${id}/names`, { lastNameEn: 'Hadasha' });
    expect(saved.status).toBe(200);
    expect((saved.body as PatientListItem).nameAuto).toEqual({ firstName: false, lastName: false, firstNameEn: true, lastNameEn: false });

    // An automatic mark without a value is dropped.
    const edited = await physio.put(`/patients/${id}`, {
      firstName: 'נועה',
      lastName: 'חיי',
      firstNameEn: 'Noa',
      lastNameEn: '',
      departmentId: sapir.id,
      active: true,
      nameAuto: { firstName: false, lastName: false, firstNameEn: true, lastNameEn: true },
    });
    expect(edited.status).toBe(200);
    expect((edited.body as PatientListItem).nameAuto).toEqual({ firstName: false, lastName: false, firstNameEn: true, lastNameEn: false });
  });
});

describe('name-label background', () => {
  const body = (over: Record<string, unknown> = {}) => ({ name: 'בית אבות הדגמה', stripColor: '#a9b7a0', departmentColor: '#8b1a1a', ...over });

  it('none / color / image; a color is required for "צבע רקע", a picture for "תמונת רקע"', async () => {
    const none = (await manager.get('/settings/institution')).body as InstitutionSettings;
    expect(none).toMatchObject({ backgroundMode: 'none', backgroundColor: null });

    expect((await manager.put('/settings/institution', body({ backgroundMode: 'color' }))).status).toBe(400);
    const color = await manager.put('/settings/institution', body({ backgroundMode: 'color', backgroundColor: '#F6F1E3' }));
    expect(color.status).toBe(200);
    expect(color.body).toMatchObject({ backgroundMode: 'color', backgroundColor: '#f6f1e3' });

    expect((await manager.put('/settings/institution', body({ backgroundMode: 'image' }))).status).toBe(400);
    const image = await manager.put('/settings/institution', body({ backgroundMode: 'image', background: PNG_1PX }));
    expect(image.body).toMatchObject({ backgroundMode: 'image', backgroundColor: '#f6f1e3' });
    expect(image.body.background).toMatch(/^data:image\/png;base64,/);

    // Removing the picture in use → back to "ללא רקע".
    const removed = await manager.put('/settings/institution', body({ background: null }));
    expect(removed.body).toMatchObject({ backgroundMode: 'none', background: null });
  });
});
