import { expect, type Page, type TestInfo } from '@playwright/test';
import { E2E_PASSWORD } from './env.ts';

/** Test users (TEST database only). Users log in with their full name. */
export const ADMIN = { fullName: 'מנהלת בדיקות', password: E2E_PASSWORD };
export const PHYSIO = { fullName: 'פיזיותרפיסט בדיקות', password: E2E_PASSWORD };
export const BOARD = { fullName: 'הנהלת בדיקות', password: E2E_PASSWORD };
const projectWord = (testInfo: TestInfo) => (testInfo.project.name === 'phone' ? 'טלפון' : 'מחשב');
/** Per browser project, for tests that end all of a user's sessions. */
export const logoutAllUser = (testInfo: TestInfo) => ({ fullName: `יציאה כללית ${projectWord(testInfo)}`, password: E2E_PASSWORD });

/** Asks for a new password ("שכחתי סיסמה") in this browser project; has a mobile phone. */
export const forgetfulUser = (testInfo: TestInfo) => ({ fullName: `שכחה ${projectWord(testInfo)}`, password: E2E_PASSWORD });

/** The test user with a temporary password for this browser project. */
export const tempUser = (testInfo: TestInfo) => ({ fullName: `משתמש זמני ${projectWord(testInfo)}`, password: E2E_PASSWORD });

/**
 * Logs in through the API (fast). The browser context receives the refresh
 * cookie, so the app restores the session when a page is opened.
 */
export async function loginViaApi(page: Page, user: { fullName: string; password: string } = ADMIN): Promise<void> {
  const response = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: user.fullName, password: user.password },
  });
  expect(response.status(), await response.text()).toBe(200);
}

/** Opens the account actions (side bar on desktop, "תפריט" on phones). */
export async function openAccountMenu(page: Page): Promise<void> {
  const more = page.getByRole('navigation', { name: 'ניווט מהיר' }).getByRole('button', { name: 'תפריט' });
  if (await more.isVisible()) await more.click();
}

/** The first screen after login: the dashboard on a computer, "מחלקות" on a phone (2026-12-02). */
export const homeHeading = (page: Page) => page.getByRole('heading', { level: 1, name: /^(לוח בקרה|מחלקות( ומיקומים)?)$/ });

/** The phone bottom bar's "תפריט" button. */
export const phoneMenuButton = (page: Page) => page.getByRole('navigation', { name: 'ניווט מהיר' }).getByRole('button', { name: 'תפריט' });
