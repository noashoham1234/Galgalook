import type { NestExpressApplication } from '@nestjs/platform-express';
import { FORGOT_PASSWORD_DONE } from '@galgalook/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createTestUser, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
const web = { 'x-galgalook-client': 'web' };
const forgot = (fullName: string) => request(app.getHttpServer()).post('/api/v1/auth/forgot-password').set(web).send({ fullName });

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(() => clearTestDatabase(prisma, url));
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('"שכחתי סיסמה" and the bell', () => {
  it('the same answer for any name; a real request notifies the physio managers only (not management – 2026-12-15), once per 10 minutes', async () => {
    const manager = await loginAs(app, prisma, 'מנהלת', 'physio_manager');
    const board = await loginAs(app, prisma, 'הנהלה', 'management');
    const physio = await loginAs(app, prisma, 'פיזיו', 'physiotherapist');
    const noa = await createTestUser(prisma, { name: 'נועה שהם' });

    for (const name of ['  נועה   שהם ', 'אין כזה שם']) {
      const res = await forgot(name);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: FORGOT_PASSWORD_DONE });
    }
    expect((await forgot('')).status).toBe(400);

    const bell = await manager.get('/notifications');
    expect(bell.body.unread).toBe(1);
    expect(bell.body.items[0]).toMatchObject({ kind: 'password_reset_request', readAt: null, subject: { id: noa.id, fullName: 'נועה שהם' } });
    // Management still manages users, but does not get (or see) these requests.
    expect((await board.get('/notifications')).body.unread).toBe(0);
    expect(await prisma.notification.count({ where: { userId: board.user.id } })).toBe(0);
    // One sent to management before the change stays out of its bell.
    await prisma.notification.create({ data: { userId: board.user.id, kind: 'password_reset_request', subjectUserId: noa.id } });
    expect((await board.get('/notifications')).body).toMatchObject({ items: [], unread: 0 });
    expect((await physio.get('/notifications')).body.unread).toBe(0);

    // Again within 10 minutes: nothing new.
    await forgot('נועה שהם');
    expect((await manager.get('/notifications')).body.items).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { action: 'auth.password_reset_requested', targetUserId: noa.id } })).toBe(1);

    // Resetting her password handles the request for every manager.
    const reset = await manager.post(`/users/${noa.id}/reset-password`);
    expect(reset.status).toBe(200);
    expect((await manager.get('/notifications')).body.unread).toBe(0);
    expect((await board.get('/notifications')).body.unread).toBe(0);
  });

  it('a deactivated user does nothing; each user reads and marks only their own notifications', async () => {
    const manager = await loginAs(app, prisma, 'מנהלת', 'physio_manager');
    const other = await loginAs(app, prisma, 'מנהל שני', 'physio_manager');
    await createTestUser(prisma, { name: 'מושבתת', active: false });
    await forgot('מושבתת');
    expect((await manager.get('/notifications')).body.items).toHaveLength(0);

    await createTestUser(prisma, { name: 'דנה' });
    await forgot('דנה');
    const mine = (await manager.get('/notifications')).body.items[0];
    expect((await other.post(`/notifications/${mine.id}/read`)).status).toBe(404);
    const read = await manager.post(`/notifications/${mine.id}/read`);
    expect(read.body.unread).toBe(0);
    expect((await other.get('/notifications')).body.unread).toBe(1);
    expect((await other.post('/notifications/read-all')).body.unread).toBe(0);
    expect((await request(app.getHttpServer()).get('/api/v1/notifications').set(web)).status).toBe(401);
  });
});

describe('patient names in Hebrew or English', () => {
  beforeEach(async () => {
    await seedCatalogs(prisma);
    await seedDemoData(prisma);
  });

  it('each part is required in at least one language; an English-only name is shown and searchable', async () => {
    const physio = await loginAs(app, prisma, 'פיזיו', 'physiotherapist');
    const sapir = (await prisma.department.findUniqueOrThrow({ where: { name: 'ספיר' } })).id;
    const none = await physio.post('/patients', { firstName: '', lastName: '', departmentId: sapir, active: true });
    expect(none.status).toBe(400);
    expect(none.body.errors.map((e: { path: string }) => e.path).sort()).toEqual(['firstName', 'lastName']);

    const en = await physio.post('/patients', { firstNameEn: 'Dana', lastNameEn: 'Grinberg', departmentId: sapir, active: true });
    expect(en.status).toBe(201);
    expect(en.body).toMatchObject({ firstName: null, lastName: null, displayName: 'Grinberg Dana' });
    expect((await physio.get('/patients?q=grinb')).body.map((p: { id: string }) => p.id)).toContain(en.body.id);

    // Completing the Hebrew name from the print screen.
    const named = await physio.patch(`/patients/${en.body.id}/names`, { firstName: 'דנה', lastName: 'גרינברג' });
    expect(named.status).toBe(200);
    expect(named.body).toMatchObject({ displayName: 'גרינברג דנה', firstNameEn: 'Dana' });
    const cleared = await physio.patch(`/patients/${en.body.id}/names`, { firstName: '', firstNameEn: '' });
    expect(cleared.status).toBe(400);
    expect(cleared.body.errors).toContainEqual({ path: 'firstName', message: 'יש להזין שם פרטי, בעברית או באנגלית' });
    const board = await loginAs(app, prisma, 'הנהלה', 'management');
    expect((await board.patch(`/patients/${en.body.id}/names`, { firstName: 'x' })).status).toBe(403);
    expect(await prisma.auditLog.count({ where: { action: 'patient.updated', entityId: en.body.id } })).toBe(1);
  });

  it('demo patients have English names (for the name label)', async () => {
    const demo = await prisma.patient.findFirstOrThrow({ where: { firstName: 'מטופל/ת 07' } });
    expect(demo).toMatchObject({ firstNameEn: 'Patient 07', lastNameEn: 'Hadgama' });
  });
});

describe('a handled request disappears from every bell; a second reset is refused with who and when', () => {
  it('reset from the bell (with the request id) or from user management closes the request for all managers and is audited', async () => {
    const manager = await loginAs(app, prisma, 'מנהלת', 'physio_manager');
    const board = await loginAs(app, prisma, 'מנהלת שנייה', 'physio_manager');
    const noa = await createTestUser(prisma, { name: 'נועה שהם' });
    await forgot('נועה שהם');
    const managerRequest = (await manager.get('/notifications')).body.items[0];
    const boardRequest = (await board.get('/notifications')).body.items[0];
    expect(boardRequest).toBeTruthy();

    // The manager resets from the bell.
    expect((await manager.post(`/users/${noa.id}/reset-password`, { requestId: managerRequest.id })).status).toBe(200);
    // Gone from both bells (not only read).
    expect((await manager.get('/notifications')).body).toMatchObject({ items: [], unread: 0 });
    expect((await board.get('/notifications')).body).toMatchObject({ items: [], unread: 0 });
    // The second manager opened it a moment before it disappeared: no second reset, a clear message.
    const late = await board.post(`/users/${noa.id}/reset-password`, { requestId: boardRequest.id });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('request_already_handled');
    expect(late.body.message).toMatch(/^הסיסמה כבר אופסה על ידי מנהלת ב-\d{2}:\d{2}$/);
    // Handling the request is in the user-changes log.
    expect(await prisma.auditLog.count({ where: { action: 'auth.password_reset_request_handled', targetUserId: noa.id, actorId: manager.user.id } })).toBe(1);
    const log = await manager.get(`/users/audit?userId=${noa.id}`);
    expect(log.body.items.map((e: { action: string }) => e.action)).toContain('auth.password_reset_request_handled');

    // She can ask again later (the handled request does not block a new one).
    await forgot('נועה שהם');
    expect((await manager.get('/notifications')).body.unread).toBe(1);
    // A reset from user management (no request id) also closes it.
    expect((await manager.post(`/users/${noa.id}/reset-password`)).status).toBe(200);
    expect((await board.get('/notifications')).body.items).toHaveLength(0);
  });
});
