import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { BOARD, choose, loginViaApi, phoneMenuButton } from './fixtures.ts';

/**
 * Management (user, 2026-12-15): the first screen is the dashboard (computer and phone); "ראשי" = לוח
 * בקרה · פניות לפיזיותרפיה · כיסאות גלגלים · מחלקות (also the phone bottom bar); "ספירת מלאי" is not
 * there at all – not in the menu, and a direct address shows "אין הרשאה" (the server refuses too).
 */

test('management: the dashboard first, its own menu order, no "ספירת מלאי"', async ({ page, isMobile }) => {
  await loginViaApi(page, BOARD);
  await page.goto('/');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('לוח בקרה');
  // The first screen has no "חזרה".
  await expect(page.locator('[data-back-button]')).toHaveCount(0);
  // Nothing sticks out sideways on the phone; no WCAG 2.0 AA violation (the dashboard opens on a phone now).
  await page.waitForLoadState('networkidle');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  if (process.env.SCREENSHOTS_DIR) await page.screenshot({ path: `${process.env.SCREENSHOTS_DIR}/management-dashboard-${isMobile ? 'phone' : 'computer'}.png`, fullPage: true });

  if (isMobile) {
    const bar = page.getByRole('navigation', { name: 'ניווט מהיר' });
    // Three buttons after "תפריט" (2026-12-15); "מחלקות" and the rest are in the menu.
    await expect(bar.getByRole('listitem')).toHaveText(['תפריט', 'לוח בקרה', 'פניות לפיזיותרפיה', 'כיסאות גלגלים']);
    // The bar fits: every button inside the window.
    const width = page.viewportSize()!.width;
    for (const box of await bar.getByRole('listitem').evaluateAll((items) => items.map((i) => i.getBoundingClientRect().toJSON() as DOMRect))) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width + 1);
    }
    await phoneMenuButton(page).click();
  }
  const nav = page.getByRole('navigation', { name: 'ניווט ראשי' });
  const main = nav.getByRole('list', { name: 'ראשי' }).getByRole('link');
  await expect(main).toHaveText(['לוח בקרה', 'פניות לפיזיותרפיה', 'כיסאות גלגלים', 'מחלקות']);
  await expect(nav.getByRole('link', { name: 'ספירת מלאי' })).toHaveCount(0);
  await expect(nav.getByRole('list', { name: 'כלים' }).getByRole('link').first()).toHaveText('הוספת כיסאות');
  if (isMobile) await page.keyboard.press('Escape');

  await page.goto('/stocktake');
  await expect(page.getByText('אין הרשאה')).toBeVisible();
});

test('the physio manager: still "מחלקות" first and "ספירת מלאי" in the menu', async ({ page, isMobile }) => {
  await loginViaApi(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/locations$/);
  if (isMobile) await phoneMenuButton(page).click();
  await expect(page.getByRole('navigation', { name: 'ניווט ראשי' }).getByRole('link', { name: 'ספירת מלאי' })).toBeVisible();
});

test('management adds chairs (2026-12-15): from the menu, institution chairs by hand – no private chair, no printing, no stocktake', async ({ page, isMobile }) => {
  await loginViaApi(page, BOARD);
  await page.goto('/dashboard');
  if (isMobile) await phoneMenuButton(page).click();
  const menu = isMobile ? page.getByRole('dialog', { name: 'תפריט' }) : page.getByRole('navigation', { name: 'ניווט ראשי' });
  await menu.getByRole('link', { name: 'הוספת כיסאות' }).click();
  await expect(page.getByRole('heading', { name: 'הוספת כיסאות', level: 1 })).toBeVisible();
  // Institution chairs only: no "של מי הכיסא", no single-chair form link.
  await expect(page.locator('[data-addition-ownership]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /הוספת כיסא בודד/ })).toHaveCount(0);
  const line = page.locator('[data-addition-line="0"]');
  await choose(line, 'דגם', 'כיסא ממונע', { exact: true });
  await choose(line, 'מידה', '51X40', { exact: true });
  await page.getByRole('radio', { name: 'מחסן קומת כניסה' }).check();
  await page.getByRole('button', { name: 'הוספת כיסא אחד' }).click();
  await expect(page.getByRole('heading', { name: 'נוסף כיסא אחד', level: 1 }).or(page.getByRole('heading', { name: /^נוספ/, level: 1 }))).toBeVisible();
  await expect(page.locator('[data-addition-codes]')).toContainText('WC-');
  // Printing is not theirs: no button.
  await expect(page.getByRole('button', { name: 'הדפסת ברקודים' })).toHaveCount(0);
  // "פניות לפיזיותרפיה": no "רק שלי" for management.
  await page.goto('/physio-requests');
  await expect(page.getByRole('heading', { level: 1, name: 'פניות לפיזיותרפיה' })).toBeVisible();
  await expect(page.locator('[data-physio-mine]')).toHaveCount(0);
});
