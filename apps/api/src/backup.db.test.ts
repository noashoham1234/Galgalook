import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backupDatabase, databaseExists, dbNameOf, dbUser, loadRootEnv, restoreDatabase, ROOT } from '../scripts/backup-lib.ts';
import { clearTestDatabase, testDatabaseUrl } from '../test/db.ts';
import { createPrismaClient } from './prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from './seed/seed.ts';

/**
 * Phase 6d – the backup really restores: the test database (with the demo data) is backed up,
 * restored into a NEW database, and every table has the same rows there. A restore never
 * overwrites: an existing name is refused.
 */
const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
const restoredName = 'galgalook_restorecheck_test';
const restoredUrl = (() => {
  const u = new URL(url);
  u.pathname = `/${restoredName}`;
  return u.toString();
})();
const dir = mkdtempSync(join(tmpdir(), 'galgalook-backup-'));

function dropRestored() {
  // Only the scratch copy this test made (its name ends with _test).
  spawnSync('docker', ['compose', 'exec', '-T', 'db', 'dropdb', '-U', dbUser(), '--if-exists', restoredName], { cwd: ROOT });
}

beforeAll(async () => {
  loadRootEnv();
  dropRestored();
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  await seedDemoData(prisma);
});
afterAll(async () => {
  dropRestored();
  rmSync(dir, { recursive: true, force: true });
  await prisma.$disconnect();
});

async function rowCounts(client: ReturnType<typeof createPrismaClient>) {
  const tables = await client.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`;
  const counts: Record<string, number> = {};
  for (const { tablename } of tables) {
    const [row] = await client.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT count(*) AS n FROM "public"."${tablename}"`);
    counts[tablename] = Number(row!.n);
  }
  return counts;
}

describe('6d – backup and restore', () => {
  it('backs up to a file and restores into a new database with exactly the same rows', async () => {
    const { file, bytes } = await backupDatabase(dbNameOf(url), join(dir, 'check.dump'));
    expect(bytes).toBeGreaterThan(10_000);
    await restoreDatabase(file, restoredName);
    expect(databaseExists(restoredName)).toBe(true);

    const restored = createPrismaClient(restoredUrl);
    try {
      const before = await rowCounts(prisma);
      const after = await rowCounts(restored);
      expect(after).toEqual(before);
      expect(after.wheelchairs).toBeGreaterThan(10);
      expect(after.patients).toBeGreaterThan(10);
      // The rules in SQL came back too (a unique index of the schema).
      const [index] = await restored.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(*) AS n FROM pg_indexes WHERE indexname = 'repairs_one_open_per_wheelchair'`;
      expect(Number(index!.n)).toBe(1);
    } finally {
      await restored.$disconnect();
    }

    // Never over existing data: the same name again is refused, and nothing changed.
    await expect(restoreDatabase(file, restoredName)).rejects.toThrow(/כבר קיים/);
    await expect(restoreDatabase(file, dbNameOf(url))).rejects.toThrow(/כבר קיים/);
  }, 120_000);

  it('refuses names that are not plain database names', async () => {
    await expect(restoreDatabase(join(dir, 'check.dump'), 'x; DROP DATABASE galgalook')).rejects.toThrow(/לא תקין/);
  });
});
