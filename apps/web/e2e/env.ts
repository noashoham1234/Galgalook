import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Settings shared by playwright.config.ts and the global setup. */

export const WEB_PORT = 4173;
/** A separate API instance for the browser tests, on the TEST database. */
export const E2E_API_PORT = 3101;
/** Password of the test users in the TEST database only (not a real secret). */
export const E2E_PASSWORD = 'e2e-password-123';

/** QR token given to chair WC-000003 in the TEST database, shown by the fake camera. */
export const E2E_QR_TOKEN = 'e2eScanTestToken000003';
export const E2E_QR_CHAIR = 'WC-000003';

export const ROOT_DIR = fileURLToPath(new URL('../../..', import.meta.url));

/** The fake camera video (created by the global setup, git-ignored). */
export const FAKE_CAMERA_FILE = fileURLToPath(new URL('./.generated/qr-camera.y4m', import.meta.url));

/** DATABASE_URL_TEST from the repo-root .env. */
export function testDatabaseUrl(): string {
  const envFile = `${ROOT_DIR}/.env`;
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST is missing. Run: npm run setup:env');
  if (!new URL(url).pathname.endsWith('_test')) throw new Error('DATABASE_URL_TEST must point to a *_test database');
  return url;
}
