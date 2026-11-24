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
