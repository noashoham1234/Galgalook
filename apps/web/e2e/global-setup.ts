import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { E2E_PASSWORD, ROOT_DIR, testDatabaseUrl } from './env.ts';

/** Before the browser tests: migrate the TEST database and create the test users. */
export default function globalSetup(): void {
  const env = { ...process.env, DATABASE_URL: testDatabaseUrl(), E2E_PASSWORD };
  const apiDir = `${ROOT_DIR}/apps/api`;
  // Node runs the scripts directly (no shell).
  const run = (args: string[]) => execFileSync(process.execPath, args, { cwd: apiDir, env, stdio: 'inherit' });
  const prismaCli = createRequire(`${apiDir}/package.json`).resolve('prisma/build/index.js');
  try {
    run([prismaCli, 'migrate', 'deploy']);
    run(['scripts/e2e-setup.ts']);
  } catch {
    throw new Error('Could not prepare the test database. Is Docker Desktop running? Start the database with: npm run db:up');
  }
}
