import { expect, test } from '@playwright/test';

test('app loads in Hebrew RTL and the main inventory flow works', async ({ page }) => {
  await page.goto('/');

  // Hebrew + RTL document
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page).toHaveTitle('גלגלוק');

  // Dashboard with the visible demo-data badge
  await expect(page.getByRole('heading', { level: 1, name: 'לוח בקרה' })).toBeVisible();
  await expect(page.getByText('נתוני הדגמה').first()).toBeVisible();

  // Inventory list
  await page.goto('/wheelchairs');
  await expect(page.getByRole('heading', { level: 1, name: 'כיסאות גלגלים' })).toBeVisible();
  await page.getByLabel('חיפוש', { exact: true }).fill('WC-000005');
  const result = page.getByRole('link', { name: /WC-000005/ }).filter({ visible: true }).first();
  await expect(result).toBeVisible();

  // Detail page
  await result.click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('WC-000005');
  await expect(page.getByRole('heading', { name: 'מיקום מדווח אחרון' })).toBeVisible();

  // The page body never scrolls sideways (works at phone width too)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('web app manifest is Hebrew and RTL', async ({ request }) => {
  const response = await request.get('/manifest.webmanifest');
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest.short_name).toBe('גלגלוק');
  expect(manifest.lang).toBe('he');
  expect(manifest.dir).toBe('rtl');
  expect(manifest.display).toBe('standalone');
});

test('smart search, filter tags and multi-select for QR labels', async ({ page }) => {
  await page.goto('/wheelchairs');
  await expect(page.getByRole('heading', { level: 1, name: 'כיסאות גלגלים' })).toBeVisible();

  // The removed status no longer exists; the four final statuses are always visible.
  await expect(page.getByText('ממתין לבדיקה')).toHaveCount(0);
  for (const label of ['זמין', 'משויך', 'בתיקון', 'הוצא משימוש']) {
    await expect(page.getByRole('checkbox', { name: label, exact: true })).toBeVisible();
  }

  // Typing just "5" lists every chair whose number contains 5, with WC-000005 first.
  await page.getByLabel('חיפוש', { exact: true }).fill('5');
  await expect(page.getByText('4 כיסאות', { exact: true })).toBeVisible();
  const results = page.getByRole('link', { name: /WC-\d{6}/ }).filter({ visible: true });
  await expect(results).toHaveCount(4);
  await expect(results.first()).toContainText('WC-000005');

  // Every active filter is shown as a removable tag.
  await page.getByRole('button', { name: 'הסרת סינון: חיפוש: 5' }).click();
  const available = page.getByRole('checkbox', { name: 'זמין', exact: true });
  await available.click();
  await expect(available).toBeChecked();
  const tag = page.getByRole('button', { name: 'הסרת סינון: סטטוס: זמין' });
  await expect(tag).toBeVisible();
  await page.getByRole('button', { name: 'ניקוי הכול' }).first().click();
  await expect(tag).toHaveCount(0);

  // Select all chairs on the page, then print labels (Phase 3 message for now).
  await page.getByRole('checkbox', { name: 'בחר הכול בעמוד' }).check();
  await expect(page.getByText('נבחרו 12 כיסאות').first()).toBeVisible();
  await page.getByRole('checkbox', { name: 'בחירת WC-000001' }).filter({ visible: true }).uncheck();
  await expect(page.getByText('נבחרו 11 כיסאות').first()).toBeVisible();
  await page.getByRole('button', { name: 'הדפסת מדבקות QR' }).click();
  await expect(page.getByText(/תתווסף בשלב 3/)).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
