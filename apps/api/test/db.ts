import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PrismaClient } from '../src/generated/prisma/client.ts';

/**
 * Helpers for tests that use the real PostgreSQL TEST database (galgalook_test).
 * They refuse to touch any database whose name does not end with "_test",
 * so development data can never be cleared by a test.
 */

export function testDatabaseUrl(): string {
  const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST is missing. Run: npm run setup:env');
  assertTestDatabase(url);
  return url;
}

export function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to use database "${name}" for tests: its name must end with "_test".`);
  }
}

/** Empties every table of the TEST database (between test files). */
export async function clearTestDatabase(prisma: PrismaClient, url: string): Promise<void> {
  assertTestDatabase(url);
  const rows = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const tables = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}
