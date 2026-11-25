import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { chairQrLink } from '@galgalook/shared';
import { E2E_PASSWORD, E2E_QR_TOKEN, FAKE_CAMERA_FILE, ROOT_DIR, testDatabaseUrl, WEB_PORT } from './env.ts';
import { writeQrCameraVideo } from './fakeCamera.ts';

/** Before the browser tests: migrate the TEST database and create the test users. */
export default function globalSetup(): void {
  // The fake camera shows the label of WC-000003 (on the test address).
  writeQrCameraVideo(FAKE_CAMERA_FILE, chairQrLink(`http://localhost:${WEB_PORT}`, E2E_QR_TOKEN));
  const env = { ...process.env, DATABASE_URL: testDatabaseUrl(), E2E_PASSWORD, E2E_QR_TOKEN };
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
