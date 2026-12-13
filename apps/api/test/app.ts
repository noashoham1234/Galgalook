import type { NestExpressApplication } from '@nestjs/platform-express';
import { normalizeLoginName, type UserRole } from '@galgalook/shared';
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
    API_RATE_LIMIT: '100000',
    API_HEAVY_RATE_LIMIT: '100000',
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
  /** `name` is the full name (also the login name). */
  data: { name: string; role?: UserRole; active?: boolean; mustChangePassword?: boolean; password?: string; mobilePhone?: string | null },
) {
  return prisma.user.create({
    data: {
      loginName: normalizeLoginName(data.name),
      fullName: data.name,
      mobilePhone: data.mobilePhone ?? null,
      role: data.role ?? 'physiotherapist',
      active: data.active ?? true,
      mustChangePassword: data.mustChangePassword ?? false,
      passwordHash: await hashPassword(data.password ?? TEST_PASSWORD),
    },
  });
}

/** Creates a user with a role and returns request helpers that are logged in as them. */
export async function loginAs(app: NestExpressApplication, prisma: PrismaClient, name: string, role: UserRole) {
  const { default: request } = await import('supertest');
  const web = { 'x-galgalook-client': 'web' };
  const user = await createTestUser(prisma, { name, role });
  const res = await request(app.getHttpServer()).post('/api/v1/auth/login').set(web).send({ fullName: name, password: TEST_PASSWORD });
  if (res.status !== 200) throw new Error(`login failed for ${name}: ${res.status}`);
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
