import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { testDatabaseUrl } from './db.ts';

/**
 * Runs once before the database tests: applies all migrations to the TEST
 * database (galgalook_test). Never touches the development database.
 */
export default function setup(): void {
  const url = testDatabaseUrl();
  const apiDir = fileURLToPath(new URL('..', import.meta.url));
  try {
    // Run the Prisma CLI with Node directly (no shell).
    const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
    execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: apiDir,
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    });
  } catch (error) {
    const output = String((error as { stdout?: Buffer }).stdout ?? '') + String((error as { stderr?: Buffer }).stderr ?? '');
    throw new Error(
      `Could not prepare the test database.\n` +
        `Is Docker Desktop running? Start the database with: npm run db:up\n\n${output}`,
    );
  }
}
