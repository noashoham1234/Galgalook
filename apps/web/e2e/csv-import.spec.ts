import { expect, test } from '@playwright/test';
import { ADMIN, loginViaApi } from './fixtures.ts';

/**
 * Phase 5e – CSV import: order lines into the order form (checked before saving) and chairs into the
 * inventory (preview, duplicate checks with a confirmation, barcodes). Computers only.
 */

test.skip(({ isMobile }) => isMobile, 'the orders screen is for computers');

const csv = (text: string, name: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(String.fromCharCode(0xfeff) + text, 'utf8') });

test('order lines from a file: matched to the catalog, a repeated model + size merged, a bad row listed; nothing saved', async ({ page }) => {
  await loginViaApi(page, ADMIN);
  await page.goto('/orders');
  await page.getByRole('button', { name: 'הזמנה חדשה' }).click();
  const dialog = page.getByRole('dialog', { name: 'הזמנה חדשה' });
  await expect(dialog.locator('[data-csv-import] a', { hasText: 'קובץ לדוגמה' })).toHaveAttribute('href', '/samples/order-lines-sample.csv');
  await expect(dialog.getByRole('button', { name: 'ייבוא דגמים מקובץ' })).toBeEnabled();
  await dialog.locator('[data-csv-input]').setInputFiles(
    csv('דגם,מידה,כמות,מחיר\r\nכיסא ממונע,55X40,2,3000\r\nכיסא ממונע,55/40,1,\r\nדגם שלא קיים,45X40,1,\r\n', 'הזמנה.csv'),
  );
  const filled = dialog.locator('[data-csv-filled]');
  await expect(filled).toContainText('דגם אחד מולאו מהקובץ הזמנה.csv');
  await expect(filled).toContainText('שורה אחת חזרה על דגם ומידה ואוחדה');
  await expect(filled.locator('[data-import-problems]')).toContainText('שורה 4: דגם לא מוכר: "דגם שלא קיים"');
  const line0 = dialog.locator('[data-order-line="0"]');
  await expect(line0.getByRole('combobox', { name: 'דגם', exact: true }).locator('option:checked')).toHaveText('כיסא ממונע');
  await expect(line0.getByLabel('מידה').locator('option:checked')).toHaveText('55X40');
  await expect(line0.getByLabel('כמות')).toHaveValue('3');
  await expect(line0.getByLabel('מחיר לכיסא (₪)')).toHaveValue('3000');
  await expect(line0.getByText('מהקובץ – אפשר לשנות')).toBeVisible();
  await dialog.getByRole('button', { name: 'ביטול' }).click();
});

test('chairs from a file: preview, rows with a problem left out, the same file again and existing serial numbers need a confirmation, barcodes', async ({ page }) => {
  const stamp = `${Date.now() % 1000000}`;
  const file = csv(
    [
      'דגם,מידה,מחסן,יצרן,מספר סידורי,תאריך רכישה,הערות',
      `TIS,45X40,מחסן פיזיותרפיה,יצרן הדגמה,E2E-${stamp}-1,31/12/2024,`,
      'ריקליינר,40X40,מחסן מבואה,,,,',
      'ריקליינר,40X40,ספיר,,,,',
    ].join('\r\n'),
    `כיסאות-${stamp}.csv`,
  );
  await loginViaApi(page, ADMIN);
  await page.goto('/orders?tab=receiving');
  await page.getByRole('button', { name: 'ייבוא כיסאות מקובץ' }).click();
  const dialog = page.getByRole('dialog', { name: 'ייבוא כיסאות מקובץ' });
  await expect(dialog.getByRole('button', { name: 'בחירת קובץ' })).toBeEnabled();
  await dialog.locator('[data-csv-input]').setInputFiles(file);
  await expect(dialog.locator('[data-import-ready]')).toContainText('2 כיסאות מוכנים לייבוא');
  await expect(dialog.locator('[data-import-problems]')).toContainText('שורה 4: מחסן לא מוכר: "ספיר"');
  await expect(dialog.locator('[data-import-preview] tbody tr')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'ייבוא 2 כיסאות' }).click();
  const done = page.getByRole('dialog', { name: 'יובאו 2 כיסאות' });
  await expect(done.locator('[data-import-codes]')).toContainText('WC-');
  await done.getByRole('button', { name: 'סגירה' }).click();

  // The same file again: two confirmations (the file, then its serial number), then it is imported.
  await page.getByRole('button', { name: 'ייבוא כיסאות מקובץ' }).click();
  const again = page.getByRole('dialog', { name: 'ייבוא כיסאות מקובץ' });
  await again.locator('[data-csv-input]').setInputFiles(file);
  await again.getByRole('button', { name: 'ייבוא 2 כיסאות' }).click();
  await expect(again.locator('[data-import-confirm="repeat"]')).toContainText('הקובץ הזה כבר יובא');
  await again.getByRole('button', { name: 'לייבא בכל זאת' }).click();
  await expect(again.locator('[data-import-confirm="serial"]')).toContainText(`E2E-${stamp}-1 כבר קיים בכיסא`);
  await again.getByRole('button', { name: 'לייבא בכל זאת' }).click();
  const doneAgain = page.getByRole('dialog', { name: 'יובאו 2 כיסאות' });
  await doneAgain.getByRole('button', { name: 'הדפסת ברקודים' }).click();
  await expect(page).toHaveURL(/\/labels\?chairs=/);
  await expect(page.getByRole('button', { name: /^הסרת WC-\d+ מההדפסה$/ })).toHaveCount(2);
});
