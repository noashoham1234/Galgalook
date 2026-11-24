import { expect, type Page, type TestInfo } from '@playwright/test';
import { E2E_PASSWORD } from './env.ts';

export const ADMIN = { username: 'e2e.admin', fullName: 'מנהלת בדיקות', password: E2E_PASSWORD };

/** The test user with a temporary password for this browser project. */
export const tempUser = (testInfo: TestInfo) => ({ username: `e2e.temp.${testInfo.project.name}`, password: E2E_PASSWORD });

/**
 * Logs in through the API (fast). The browser context receives the refresh
 * cookie, so the app restores the session when a page is opened.
 */
export async function loginViaApi(page: Page, user = ADMIN): Promise<void> {
  const response = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { username: user.username, password: user.password },
  });
  expect(response.status(), await response.text()).toBe(200);
}

/** Opens the account actions (side bar on desktop, "עוד" menu on phones). */
export async function openAccountMenu(page: Page): Promise<void> {
  const more = page.getByRole('button', { name: 'עוד' });
  if (await more.isVisible()) await more.click();
}
