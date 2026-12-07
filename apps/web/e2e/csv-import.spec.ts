import { expect, test } from '@playwright/test';
import { ADMIN, loginViaApi } from './fixtures.ts';

/**
 * Phase 5e – CSV import of chairs, one of the ways of "הוספת כיסאות" (preview, duplicate checks with a
 * confirmation, barcodes). One run is enough: the computer.
 */

test.skip(({ isMobile }) => isMobile, 'the same dialog on a phone');

const csv = (text: string, name: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(String.fromCharCode(0xfeff) + text, 'utf8') });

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
  await page.goto('/wheelchairs/add');
  await page.getByRole('button', { name: /^ייבוא מקובץ אקסל/ }).click();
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
  await page.getByRole('button', { name: /^ייבוא מקובץ אקסל/ }).click();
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
