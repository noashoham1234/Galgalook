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

/** A physiotherapist who stars departments ("המחלקות שלי") in this browser project. */
export const starUser = (testInfo: TestInfo) => ({ fullName: `כוכבים ${projectWord(testInfo)}`, password: E2E_PASSWORD });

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

/** Opens a department page from "מחלקות" (the main screen since 2026-12-02). */
export async function openDepartment(page: Page, name: string) {
  await page.goto('/locations');
  await page.getByRole('region', { name: 'מחלקות' }).getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

/** The patient search on "מחלקות" (all departments) → the patient page. */
export async function openPatient(page: Page, name: string) {
  await page.goto('/locations');
  await page.getByLabel('חיפוש מטופל/ת').fill(name);
  await page.locator(`[data-patient-result="${name}"]`).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
}

/**
 * The patient's actions list ("one door", 2026-12-09 – it replaced the patient ⋮): "עריכה" →
 * "עריכת פרטים", "מדבקת שם" → "הדפסת מדבקת שם" (old names still accepted).
 */
export async function patientMenu(page: Page, item: string) {
  const name = item === 'עריכה' ? 'עריכת פרטים' : item === 'מדבקת שם' ? 'הדפסת מדבקת שם' : item;
  await page.locator('[data-patient-actions]').first().getByRole('button', { name, exact: true }).click();
}

/** The computer chair page's ⋮ ("הדפסת ברקוד", "ברקוד הכיסא", "הוצאה משימוש" – 4R-f). */
export async function openChairMenu(page: Page) {
  await page.getByRole('button', { name: /^פעולות נוספות עבור WC-/ }).click();
}

/** The assignment flow's window ("one door"): its title is the question of the step, so it is found by that title, not a fixed name. */
export function flowDialog(page: Page) {
  return page.getByRole('dialog').filter({ has: page.locator('[data-flow-question]') });
}
