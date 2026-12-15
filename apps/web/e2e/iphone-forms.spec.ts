import { expect, test, type Locator } from '@playwright/test';
import { ADMIN, loginViaApi } from './fixtures.ts';

/**
 * Phone forms (2026-12-08, found on an iPhone): the date field is as wide and as tall as the other fields
 * and stays inside its frame; in the long chair form the last field can be brought above the
 * "ביטול / שמירה" bar. Runs on the Android phone (Chrome) and the iPhone (WebKit) projects.
 */

test.skip(({ isMobile }) => !isMobile, 'phones only');

const box = async (l: Locator) => (await l.boundingBox())!;

test('the date field is the size of the other fields and inside the form (chair form and "הוספת כיסאות")', async ({ page }) => {
  await loginViaApi(page, ADMIN);
  for (const [path, dateName, otherName] of [
    ['/wheelchairs/new', 'תאריך רכישה', 'יצרן (רשות)'],
    ['/wheelchairs/add', 'תאריך רכישה', 'הערות (רשות)'],
  ] as const) {
    await page.goto(path);
    const date = page.getByLabel(dateName, { exact: false }).and(page.locator('input[type="date"]'));
    const other = page.getByRole('textbox', { name: otherName, exact: true });
    await expect(date).toBeVisible();
    const d = await box(date);
    const o = await box(other);
    const viewport = page.viewportSize()!;
    // Inside the screen, as wide as a field of the same column, the same height (±2px).
    expect(d.x).toBeGreaterThanOrEqual(0);
    expect(d.x + d.width).toBeLessThanOrEqual(viewport.width);
    expect(Math.abs(d.width - o.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(d.height - o.height)).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test('the last field of the chair form can be seen above the "ביטול / שמירה" bar', async ({ page }) => {
  await loginViaApi(page, ADMIN);
  await page.goto('/wheelchairs/new');
  const notes = page.getByRole('textbox', { name: 'הערות (רשות)', exact: true });
  await notes.focus();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const bar = page.getByRole('button', { name: 'שמירה' }).locator('xpath=..');
  const n = await box(notes);
  const b = await box(bar);
  expect(n.y + n.height).toBeLessThanOrEqual(b.y);
});

test('every phone form can be scrolled to its end above the bottom bar (2026-12-08)', async ({ page }) => {
  await loginViaApi(page, ADMIN);
  const nav = page.getByRole('navigation', { name: 'ניווט מהיר' });
  for (const [path, last] of [
    ['/wheelchairs/add', page.getByRole('button', { name: /^הוספת כיסא/ })],
    ['/wheelchairs/new', page.getByRole('textbox', { name: 'הערות (רשות)', exact: true })],
  ] as const) {
    await page.goto(path);
    await expect(last).toBeVisible();
    // Scroll again until the page has settled (under load the form may still grow after the first scroll).
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const l = await box(last);
      const n = await box(nav);
      expect(l.y + l.height, path).toBeLessThanOrEqual(n.y);
    }).toPass({ timeout: 10_000 });
  }
});

test('the login screen fits the phone screen without scrolling; the logo ~35px, the subtitle ~14px (2026-12-15)', async ({ page }) => {
  await page.goto('/login');
  const logo = page.locator('[data-auth-brand] img[data-app-logo]');
  await expect(logo).toBeVisible();
  const h = (await logo.boundingBox())!.height;
  expect(h).toBeGreaterThanOrEqual(34);
  expect(h).toBeLessThanOrEqual(36);
  const subtitle = page.locator('[data-auth-brand] p');
  const size = await subtitle.evaluate((p) => parseFloat(getComputedStyle(p).fontSize));
  expect(size).toBeGreaterThanOrEqual(13);
  expect(size).toBeLessThanOrEqual(15);
  // Everything up to "שכחתי סיסמה" is on the screen, and the page does not scroll.
  const viewport = page.viewportSize()!;
  for (const target of [page.getByRole('button', { name: 'כניסה' }), page.getByRole('link', { name: 'שכחתי סיסמה' })]) {
    const b = (await target.boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(viewport.height);
  }
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(1);
});
