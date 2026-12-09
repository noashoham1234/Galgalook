import type { NestExpressApplication } from '@nestjs/platform-express';
import { ACCESSIBILITY_REVIEW_DATE, INSTITUTION_DEFAULTS, type AccessibilityStatementInfo, type InstitutionSettings, type ReportPdfFile } from '@galgalook/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs } from '../seed/seed.ts';

/** Phase 6c: "הצהרת נגישות" – the coordinator in "הגדרות מוסד" and the public statement data. */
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

const base = { name: 'מוסד לבדיקה', stripColor: INSTITUTION_DEFAULTS.stripColor, departmentColor: INSTITUTION_DEFAULTS.departmentColor };
const publicGet = () => request(app.getHttpServer()).get('/api/v1/settings/accessibility').set('x-galgalook-client', 'web');

describe('accessibility statement (6c)', () => {
  it('the coordinator is saved in "הגדרות מוסד" ("" → none), audited, and kept when not sent', async () => {
    const saved = await manager.put('/settings/institution', { ...base, accessibilityCoordinator: { name: ' רכזת לבדיקה ', phone: '03-1234567', email: 'access@example.org' } });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((saved.body as InstitutionSettings).accessibilityCoordinator).toEqual({ name: 'רכזת לבדיקה', phone: '03-1234567', email: 'access@example.org' });

    // Saving the other settings without it keeps it.
    const kept = await manager.put('/settings/institution', base);
    expect((kept.body as InstitutionSettings).accessibilityCoordinator.name).toBe('רכזת לבדיקה');
    const cleared = await manager.put('/settings/institution', { ...base, accessibilityCoordinator: { name: '', phone: '', email: '' } });
    expect((cleared.body as InstitutionSettings).accessibilityCoordinator).toEqual({ name: null, phone: null, email: null });

    const audit = await prisma.auditLog.findMany({ where: { action: 'settings.updated' }, orderBy: { at: 'asc' } });
    expect(audit[0]!.after).toMatchObject({ accessibilityCoordinator: { name: 'רכזת לבדיקה', phone: '03-1234567', email: 'access@example.org' } });
    expect(audit.at(-1)!.after).toMatchObject({ accessibilityCoordinator: { name: null, phone: null, email: null } });
  });

  it('refuses a bad phone or email, and a physiotherapist', async () => {
    const badPhone = await manager.put('/settings/institution', { ...base, accessibilityCoordinator: { name: '', phone: 'abc', email: '' } });
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.errors[0]).toMatchObject({ path: 'accessibilityCoordinator.phone' });
    const badEmail = await manager.put('/settings/institution', { ...base, accessibilityCoordinator: { name: '', phone: '', email: 'not-an-email' } });
    expect(badEmail.body.errors[0]).toMatchObject({ path: 'accessibilityCoordinator.email' });
    expect((await physio.put('/settings/institution', { ...base, accessibilityCoordinator: { name: 'x', phone: '', email: '' } })).status).toBe(403);
  });

  it('the statement data is public (no login) and holds only the institution name and the coordinator', async () => {
    const empty = await publicGet();
    expect(empty.status).toBe(200);
    expect(empty.body as AccessibilityStatementInfo).toEqual({ institutionName: null, coordinator: { name: null, phone: null, email: null }, reviewedOn: ACCESSIBILITY_REVIEW_DATE });

    await manager.put('/settings/institution', { ...base, accessibilityCoordinator: { name: 'רכזת לבדיקה', phone: '03-1234567', email: '' } });
    const filled = await publicGet();
    expect(filled.body).toEqual({ institutionName: 'מוסד לבדיקה', coordinator: { name: 'רכזת לבדיקה', phone: '03-1234567', email: null }, reviewedOn: ACCESSIBILITY_REVIEW_DATE });
    expect(Object.keys(filled.body).sort()).toEqual(['coordinator', 'institutionName', 'reviewedOn']);
  });

  it('the report PDF is tagged (structure for screen readers)', async () => {
    const res = await manager.post('/reports/pdf', { kind: 'requests', year: 2026, period: 'q1' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const pdf = Buffer.from((res.body as ReportPdfFile).contentBase64, 'base64').toString('latin1');
    expect(pdf).toMatch(/\/StructTreeRoot/);
    expect(pdf).toMatch(/\/MarkInfo/);
  }, 60_000);
});
