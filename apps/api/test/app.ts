import type { NestExpressApplication } from '@nestjs/platform-express';
import type { UserRole } from '@galgalook/shared';
import { createApp } from '../src/app.factory.ts';
import { hashPassword } from '../src/auth/password.ts';
import { parseConfig } from '../src/config/env.ts';
import type { PrismaClient } from '../src/generated/prisma/client.ts';
import { testDatabaseUrl } from './db.ts';

/** The API wired to the TEST database, for supertest. */
export async function createTestApp(overrides: Record<string, string> = {}): Promise<NestExpressApplication> {
  const config = parseConfig({
    DATABASE_URL: testDatabaseUrl(),
    JWT_ACCESS_SECRET: 'test-secret-'.padEnd(48, 'x'),
    LOGIN_RATE_LIMIT: '1000',
    ...overrides,
  });
  const app = await createApp(config, { logger: false });
  await app.init();
  return app;
}

export const TEST_PASSWORD = 'correct-horse-battery';

/** Creates a user directly in the database (tests only). */
export async function createTestUser(
  prisma: PrismaClient,
  data: { username: string; role?: UserRole; active?: boolean; mustChangePassword?: boolean; password?: string },
) {
  return prisma.user.create({
    data: {
      username: data.username,
      fullName: `משתמש/ת בדיקה ${data.username}`,
      role: data.role ?? 'physiotherapist',
      active: data.active ?? true,
      mustChangePassword: data.mustChangePassword ?? false,
      passwordHash: await hashPassword(data.password ?? TEST_PASSWORD),
    },
  });
}

/** Creates a user with a role and returns request helpers that are logged in as them. */
export async function loginAs(app: NestExpressApplication, prisma: PrismaClient, username: string, role: UserRole) {
  const { default: request } = await import('supertest');
  const web = { 'x-galgalook-client': 'web' };
  const user = await createTestUser(prisma, { username, role });
  const res = await request(app.getHttpServer()).post('/api/v1/auth/login').set(web).send({ username, password: TEST_PASSWORD });
  if (res.status !== 200) throw new Error(`login failed for ${username}: ${res.status}`);
  const headers = { ...web, Authorization: `Bearer ${res.body.accessToken}` };
  const api = () => request(app.getHttpServer());
  return {
    user,
    get: (path: string) => api().get(`/api/v1${path}`).set(headers),
    post: (path: string, body?: object) => api().post(`/api/v1${path}`).set(headers).send(body ?? {}),
    put: (path: string, body: object) => api().put(`/api/v1${path}`).set(headers).send(body),
    patch: (path: string, body: object) => api().patch(`/api/v1${path}`).set(headers).send(body),
  };
}
