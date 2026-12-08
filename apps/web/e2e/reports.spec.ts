import { expect, test } from '@playwright/test';
import { BOARD, loginViaApi, phoneMenuButton, PHYSIO } from './fixtures.ts';

/**
 * Phase 6a – "דוחות": computers only, all three roles. The numbers themselves are checked in
 * `reports.db.test.ts`; here: the screen, the choices in the address, the header.
 */

test('a physiotherapist opens "דוחות" from the menu: purchases of a past quarter list a chair bought then; the header names the period and the department', async ({ page, isMobile }) => {
  test.skip(isMobile, 'computers only');
  // A chair bought in a quarter no other test uses.
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: PHYSIO.fullName, password: PHYSIO.password },
  });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const catalogs = await (await page.request.get('/api/v1/catalogs', { headers })).json();
  const created = await page.request.post('/api/v1/wheelchairs', {
    headers,
    data: {
      modelId: catalogs.models[0].id,
      seatSizeId: catalogs.seatSizes[0].id,
      condition: 'ready',
      storageLocationId: catalogs.locations.find((l: { type: string }) => l.type === 'storage').id,
      manufacturer: '',
      serialNumber: '',
      acquisitionDate: '2021-05-10',
      footrestType: '',
      armrestType: '',
      accessoryIds: [],
      notes: '',
    },
  });
  expect(created.status(), await created.text()).toBeLessThan(400);
  const chair = await created.json();

  await loginViaApi(page, PHYSIO);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'ניווט ראשי' }).getByRole('link', { name: 'דוחות' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'דוחות' })).toBeVisible();
  // The default: "כל כיסאות המוסד", the current quarter.
  await expect(page.getByRole('heading', { level: 2, name: 'כל כיסאות המוסד בסוף התקופה' })).toBeVisible();

  await page.getByRole('radio', { name: /^רכישות/ }).click();
  await page.getByLabel('שנה', { exact: true }).selectOption('2021');
  await page.getByLabel('תקופה', { exact: true }).selectOption({ label: 'רבעון 2 (אפריל–יוני)' });
  await expect(page).toHaveURL(/kind=purchases/);
  await expect(page).toHaveURL(/year=2021/);
  await expect(page.locator('[data-report-period]')).toContainText('רבעון 2 (אפריל–יוני) 2021');
  await expect(page.locator('[data-report-period]')).toContainText('01/04/2021 – 30/06/2021');
  await expect(page.locator('[data-report-department]')).toHaveText('כל המחלקות');
  await expect(page.locator('[data-report-produced]')).toContainText(PHYSIO.fullName);
  await expect(page.locator('[data-report-table="רשימת הכיסאות"]')).toContainText(chair.assetCode);
  await expect(page.locator('[data-report-table="לפי דגם ומידה"] [data-report-totals]')).toBeVisible();

  // A department: the chair is in a storage room, so it is not in that department's purchases.
  await page.getByLabel('מחלקה', { exact: true }).selectOption({ label: 'ספיר' });
  await expect(page.locator('[data-report-department]')).toHaveText('מחלקת ספיר');
  await expect(page.locator('[data-report-table="רשימת הכיסאות"]')).not.toContainText(chair.assetCode);

  // The address keeps the choice (reload = the same report).
  await page.reload();
  await expect(page.locator('[data-report-department]')).toHaveText('מחלקת ספיר');
  await expect(page.getByRole('radio', { name: /^רכישות/ })).toBeChecked();
});

test('management sees reports too; every report kind opens', async ({ page, isMobile }) => {
  test.skip(isMobile, 'computers only');
  await loginViaApi(page, BOARD);
  await page.goto('/reports?kind=inventory&year=2026&period=year');
  for (const [name, heading] of [
    [/^רכישות/, 'רכישות'],
    [/^כיסאות שהוצאו משימוש/, 'כיסאות שהוצאו משימוש'],
    [/^כיסאות פרטיים/, 'כיסאות פרטיים'],
    [/^בקשות לכיסאות/, 'בקשות לכיסאות'],
    [/^כל כיסאות המוסד/, 'כל כיסאות המוסד בסוף התקופה'],
  ] as const) {
    await page.getByRole('radio', { name }).click();
    await expect(page.getByRole('radio', { name })).toBeChecked();
    await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
    await expect(page.locator('[data-report-table]').first()).toBeVisible();
  }
  if (process.env.SCREENSHOTS_DIR) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: `${process.env.SCREENSHOTS_DIR}/reports-inventory.png`, fullPage: true });
  }
});

test('phones: no "דוחות" in the menu, and the address goes to "מחלקות"', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones');
  await loginViaApi(page, PHYSIO);
  await page.goto('/locations');
  await phoneMenuButton(page).click();
  await expect(page.getByRole('dialog', { name: 'תפריט' }).getByRole('link', { name: 'דוחות' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto('/reports');
  await expect(page).toHaveURL(/\/locations$/);
});
