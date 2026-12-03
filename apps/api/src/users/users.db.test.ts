import type { NestExpressApplication } from '@nestjs/platform-express';
import { DUPLICATE_USER_NAME_MESSAGE, type UserRole } from '@galgalook/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createTestUser, TEST_PASSWORD } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
const web = { 'x-galgalook-client': 'web' };
const api = () => request(app.getHttpServer());

/** Creates a user and returns a logged-in "agent" (Authorization header) for them. */
async function asUser(username: string, role: UserRole) {
  const user = await createTestUser(prisma, { name: username, role });
  const res = await api().post('/api/v1/auth/login').set(web).send({ fullName: username, password: TEST_PASSWORD });
  expect(res.status).toBe(200);
  const auth = { ...web, Authorization: `Bearer ${res.body.accessToken}` };
  return {
    user,
    get: (path: string) => api().get(`/api/v1${path}`).set(auth),
    post: (path: string, body?: object) => api().post(`/api/v1${path}`).set(auth).send(body ?? {}),
    patch: (path: string, body: object) => api().patch(`/api/v1${path}`).set(auth).send(body),
  };
}

const loginStatus = async (username: string, password = TEST_PASSWORD) =>
  (await api().post('/api/v1/auth/login').set(web).send({ fullName: username, password })).status;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(() => clearTestDatabase(prisma, url));
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('who may manage users (server-enforced)', () => {
  it('physio manager and management may; a physiotherapist gets 403 with a Hebrew message', async () => {
    const manager = await asUser('manager', 'physio_manager');
    const management = await asUser('board', 'management');
    const physio = await asUser('physio', 'physiotherapist');
    expect((await manager.get('/users')).status).toBe(200);
    expect((await management.get('/users')).status).toBe(200);
    const denied = await physio.get('/users');
    expect(denied.status).toBe(403);
    expect(denied.body.message).toBe('אין לך הרשאה לבצע את הפעולה הזו.');
    expect((await physio.post('/users', { fullName: 'x y', role: 'physio_manager' })).status).toBe(403);
    expect((await physio.get('/users/audit')).status).toBe(403);
  });

  it('a role change applies immediately, without logging in again', async () => {
    const manager = await asUser('manager', 'physio_manager');
    const other = await asUser('other', 'management');
    expect((await other.get('/users')).status).toBe(200);
    await manager.patch(`/users/${other.user.id}`, { role: 'physiotherapist' }).expect(200);
    expect((await other.get('/users')).status).toBe(403);
  });
});

describe('add user', () => {
  it('creates the user with a temporary password shown once; it must be changed at first login', async () => {
    const manager = await asUser('manager', 'physio_manager');
    const res = await manager.post('/users', { fullName: 'יוסי כהן', role: 'physiotherapist' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ fullName: 'יוסי כהן', mobilePhone: null, role: 'physiotherapist', active: true, mustChangePassword: true });
    expect(res.body.temporaryPassword).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);

    const login = await api().post('/api/v1/auth/login').set(web).send({ fullName: 'יוסי כהן', password: res.body.temporaryPassword });
    expect(login.body.user.mustChangePassword).toBe(true);

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'user.created' } });
    expect(audit.actorId).toBe(manager.user.id);
    expect(JSON.stringify(audit)).not.toContain(res.body.temporaryPassword);
  });

  it('management may also add a physio manager (approved)', async () => {
    const management = await asUser('board', 'management');
    expect((await management.post('/users', { fullName: 'דנה לוי', role: 'physio_manager' })).status).toBe(201);
  });

  it('the full name is the login name: a taken name (spaces / English case ignored) is refused with a clear message', async () => {
    const manager = await asUser('Manager One', 'physio_manager');
    const taken = await manager.post('/users', { fullName: '  manager   ONE ', role: 'management' });
    expect(taken.status).toBe(409);
    expect(taken.body.errors).toContainEqual({ path: 'fullName', message: DUPLICATE_USER_NAME_MESSAGE });
    expect((await manager.post('/users', { fullName: 'Manager One 2', role: 'management' })).status).toBe(201);
    const bad = await manager.post('/users', { fullName: 'a<b', role: 'admin', mobilePhone: '123' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.map((e: { path: string }) => e.path).sort()).toEqual(['fullName', 'mobilePhone', 'role']);
    // Renaming into another user's name is refused too.
    const other = await asUser('other', 'physiotherapist');
    expect((await manager.patch(`/users/${other.user.id}`, { fullName: 'MANAGER ONE' })).status).toBe(409);
  });

  it('stores the mobile phone (Israeli format accepted), shows it only in user management, and the name change changes the login', async () => {
    const manager = await asUser('manager', 'physio_manager');
    const res = await manager.post('/users', { fullName: 'נועה שהם', role: 'physiotherapist', mobilePhone: '050-123 4567' });
    expect(res.body.user.mobilePhone).toBe('+972501234567');
    const list = await manager.get('/users?q=נועה');
    expect(list.body[0].mobilePhone).toBe('+972501234567');
    const login = await api().post('/api/v1/auth/login').set(web).send({ fullName: 'נועה שהם', password: res.body.temporaryPassword });
    expect(login.body.user).not.toHaveProperty('mobilePhone');
    await manager.patch(`/users/${res.body.user.id}`, { fullName: 'נועה שהם כהן', mobilePhone: '' }).expect(200);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'user.updated' } });
    expect(audit.after).toEqual({ fullName: 'נועה שהם כהן', mobilePhone: null });
    expect(await loginStatus('נועה שהם', res.body.temporaryPassword)).toBe(401);
    expect(await loginStatus('נועה שהם כהן', res.body.temporaryPassword)).toBe(200);
  });
});

describe('edit, deactivate and the rules that protect the system', () => {
  it('records before/after when the name or role changes', async () => {
    const manager = await asUser('manager', 'physio_manager');
    const other = await asUser('other', 'physiotherapist');
    await manager.patch(`/users/${other.user.id}`, { fullName: 'שם חדש', role: 'management' }).expect(200);
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: 'user.updated' } });
    expect(entry.before).toEqual({ fullName: other.user.fullName, role: 'physiotherapist' });
    expect(entry.after).toEqual({ fullName: 'שם חדש', role: 'management' });
    expect(entry.targetUserId).toBe(other.user.id);
  });

  it('nobody can change their own role or deactivate themselves', async () => {
    const manager = await asUser('manager', 'physio_manager');
    await asUser('second', 'physio_manager');
    const role = await manager.patch(`/users/${manager.user.id}`, { role: 'management' });
    expect(role.status).toBe(409);
    expect(role.body.message).toBe('אי אפשר לשנות את התפקיד של עצמך.');
    expect((await manager.post(`/users/${manager.user.id}/deactivate`)).body.message).toBe('אי אפשר להשבית את עצמך.');
    // Changing one's own name is fine.
    expect((await manager.patch(`/users/${manager.user.id}`, { fullName: 'שם מעודכן' })).status).toBe(200);
  });

  it('always keeps at least one active physio manager', async () => {
    const board = await asUser('board', 'management');
    const onlyManager = await createTestUser(prisma, { name: 'onlymanager', role: 'physio_manager' });
    for (const res of [
      await board.patch(`/users/${onlyManager.id}`, { role: 'physiotherapist' }),
      await board.post(`/users/${onlyManager.id}/deactivate`),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('חייב להישאר לפחות מנהל/ת פיזיותרפיה פעיל/ה אחד/ת.');
    }
    // With a second active manager it is allowed.
    await createTestUser(prisma, { name: 'second', role: 'physio_manager' });
    expect((await board.post(`/users/${onlyManager.id}/deactivate`)).status).toBe(200);
  });

  it('deactivation logs the user out everywhere and blocks login; reactivation restores it; nothing is deleted', async () => {
    const manager = await asUser('manager', 'physio_manager');
    const other = await asUser('other', 'physiotherapist');
    await manager.post(`/users/${other.user.id}/deactivate`).expect(200);
    expect((await other.get('/auth/me')).status).toBe(401);
    expect(await loginStatus('other')).toBe(403);
    await manager.post(`/users/${other.user.id}/reactivate`).expect(200);
    expect(await loginStatus('other')).toBe(200);
    expect(await prisma.user.count()).toBe(2);
  });

  it('unknown or malformed ids answer 404', async () => {
    const manager = await asUser('manager', 'physio_manager');
    expect((await manager.post('/users/not-a-uuid/deactivate')).status).toBe(404);
    expect((await manager.post('/users/0198c0de-0000-7000-8000-000000000000/deactivate')).status).toBe(404);
  });
});

describe('passwords and sessions', () => {
  it('reset password: new temporary password, old one stops working, sessions end, lock is cleared', async () => {
    const manager = await asUser('manager', 'physio_manager');
    const other = await asUser('other', 'physiotherapist');
    await prisma.user.update({ where: { id: other.user.id }, data: { lockedUntil: new Date(Date.now() + 60_000) } });
    const res = await manager.post(`/users/${other.user.id}/reset-password`);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ mustChangePassword: true, locked: false });
    expect((await other.get('/auth/me')).status).toBe(401);
    expect(await loginStatus('other')).toBe(401);
    expect(await loginStatus('other', res.body.temporaryPassword)).toBe(200);
    // Resetting one's own password goes through "החלפת סיסמה".
    expect((await manager.post(`/users/${manager.user.id}/reset-password`)).status).toBe(409);
  });

  it('"ניתוק מכל המכשירים" for a user ends all their sessions and is audited', async () => {
    const manager = await asUser('manager', 'physio_manager');
    const phone = await asUser('other', 'physiotherapist');
    const desktop = await api().post('/api/v1/auth/login').set(web).send({ fullName: 'other', password: TEST_PASSWORD });
    const res = await manager.post(`/users/${phone.user.id}/revoke-sessions`);
    expect(res.body).toEqual({ sessionsEnded: 2 });
    expect((await phone.get('/auth/me')).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${desktop.body.accessToken}`)).status).toBe(401);
    // They can log in again.
    expect(await loginStatus('other')).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: 'user.sessions_revoked', actorId: manager.user.id } })).toBe(1);
  });

  it('"יציאה מכל המכשירים" for oneself ends every own session, including this one', async () => {
    const me = await asUser('physio', 'physiotherapist');
    const other = await api().post('/api/v1/auth/login').set(web).send({ fullName: 'physio', password: TEST_PASSWORD });
    expect((await me.post('/auth/logout-all')).status).toBe(204);
    expect((await me.get('/auth/me')).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${other.body.accessToken}`)).status).toBe(401);
    expect(await prisma.auditLog.count({ where: { action: 'auth.logout_all' } })).toBe(1);
  });
});

describe('user-changes log', () => {
  it('lists user changes newest first with who did it and to whom (no login noise)', async () => {
    const manager = await asUser('manager', 'physio_manager');
    const created = await manager.post('/users', { fullName: 'יוסי כהן', role: 'physiotherapist' });
    await manager.patch(`/users/${created.body.user.id}`, { role: 'management' }).expect(200);
    const res = await manager.get('/users/audit');
    expect(res.status).toBe(200);
    expect(res.body.items.map((e: { action: string }) => e.action)).toEqual(['user.updated', 'user.created']);
    expect(res.body.items[0]).toMatchObject({
      actor: { fullName: manager.user.fullName },
      target: { fullName: 'יוסי כהן' },
      before: { role: 'physiotherapist' },
      after: { role: 'management' },
    });
    const forOne = await manager.get(`/users/audit?userId=${manager.user.id}`);
    expect(forOne.body.items).toEqual([]);
  });
});

describe('deleting a user (after the 4R review)', () => {
  it('only a deactivated user, never oneself; gone from the list, cannot log in, the name stays in the history; audited with who deleted', async () => {
    const manager = await asUser('manager', 'physio_manager');
    const other = await asUser('leaving user', 'physiotherapist');
    // Still active: refused.
    const active = await manager.post(`/users/${other.user.id}/delete`);
    expect(active.status).toBe(409);
    expect(active.body.message).toBe('אפשר למחוק רק משתמש/ת מושבת/ת. יש להשבית קודם.');
    expect((await manager.post(`/users/${manager.user.id}/delete`)).status).toBe(409);
    await manager.post(`/users/${other.user.id}/deactivate`).expect(200);
    await manager.post(`/users/${other.user.id}/delete`).expect(200);

    const list = await manager.get('/users?status=all');
    expect(list.body.map((u: { id: string }) => u.id)).not.toContain(other.user.id);
    expect(await loginStatus('leaving user')).toBe(401);
    // The row stays (the name for the history); no more actions on it.
    const row = await prisma.user.findUniqueOrThrow({ where: { id: other.user.id } });
    expect(row.fullName).toBe('leaving user');
    expect(row.deletedById).toBe(manager.user.id);
    expect((await manager.post(`/users/${other.user.id}/reactivate`)).status).toBe(404);
    // The name is free again.
    expect((await manager.post('/users', { fullName: 'leaving user', role: 'physiotherapist' })).status).toBe(201);

    const audit = await manager.get(`/users/audit?userId=${other.user.id}`);
    const deleted = audit.body.items.find((i: { action: string }) => i.action === 'user.deleted');
    expect(deleted).toMatchObject({ actor: { id: manager.user.id }, target: { fullName: 'leaving user' } });
  });
});
