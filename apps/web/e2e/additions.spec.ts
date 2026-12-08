import { expect, test, type Locator } from '@playwright/test';
import { ADMIN, loginViaApi } from './fixtures.ts';

/**
 * "הוספת כיסאות" (2026-12-07 – orders were removed; the institution orders in its own system):
 * by hand (several models, serial numbers, any date), from a scanned order document (the test API's
 * fake reader: TIS 45X45 × 2, ריקליינר 40X40 × 1 and one line it cannot match), and from a CSV file
 * (csv-import.spec.ts).
 */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const select = (line: Locator, name: string) => line.getByRole('combobox', { name, exact: true });

test('by hand: two models, a manufacturer, an older date → the codes and "הדפסת ברקודים"', async ({ page }) => {
  await loginViaApi(page, ADMIN);
  await page.goto('/wheelchairs');
  await page.getByRole('link', { name: 'הוספת כיסאות' }).click();
  await expect(page).toHaveURL(/\/wheelchairs\/add$/);
  await expect(page.getByRole('heading', { name: 'הוספת כיסאות', level: 1 })).toBeVisible();
  await expect(page.getByLabel('תאריך רכישה')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  // 2026-12-08: "של מי הכיסא" first; no serial numbers.
  await expect(page.getByRole('radio', { name: 'של המוסד' })).toBeChecked();
  await expect(page.getByText('מספר סידורי')).toHaveCount(0);

  // Nothing chosen: the errors are shown, nothing is added.
  await page.getByRole('button', { name: 'הוספת כיסא אחד' }).click();
  const first = page.locator('[data-addition-line="0"]');
  await expect(first.getByText('יש לבחור דגם מהרשימה')).toBeVisible();
  await expect(page.getByText('יש לבחור מחסן')).toBeVisible();

  await select(first, 'דגם').selectOption({ label: 'TIS' });
  await select(first, 'מידה').selectOption({ label: '45X40' });
  await first.getByRole('spinbutton', { name: 'כמות', exact: true }).fill('2');
  await first.getByRole('textbox', { name: 'יצרן (רשות)', exact: true }).fill('יצרן הוספה');
  await page.getByRole('button', { name: 'הוספת דגם' }).click();
  const second = page.locator('[data-addition-line="1"]');
  await select(second, 'דגם').selectOption({ label: 'ריקליינר' });
  await select(second, 'מידה').selectOption({ label: '40X40' });
  await page.getByRole('radio', { name: 'מחסן מבואה' }).check();
  await page.getByLabel('תאריך רכישה').fill('2024-05-20');
  await page.getByRole('button', { name: 'הוספת 3 כיסאות' }).click();

  await expect(page.getByRole('heading', { name: 'נוספו 3 כיסאות', level: 1 })).toBeVisible();
  await expect(page.locator('[data-addition-codes]')).toHaveCount(2);
  await expect(page.locator('[data-addition-codes]').first()).toContainText('WC-');
  await page.getByRole('button', { name: 'הדפסת ברקודים' }).click();
  await expect(page).toHaveURL(/\/labels\?chairs=/);
  await expect(page.getByRole('button', { name: /^הסרת WC-\d+ מההדפסה$/ })).toHaveCount(3);
});

test('from a scanned order document: filled for checking, an unknown line must be fixed, the file is kept', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one run is enough (the same screen on a phone)');
  await loginViaApi(page, ADMIN);
  await page.goto('/wheelchairs/add');
  await page.getByRole('button', { name: /^סריקת קובץ ההזמנה/ }).click();
  await expect(page.getByText('לצלם רק את מסמך ההזמנה, בלי פרטי מטופלים')).toBeVisible();
  await page.locator('[data-receipt-input]').setInputFiles({ name: 'hazmana.png', mimeType: 'image/png', buffer: PNG });

  await expect(page.locator('[data-receipt-filled]')).toContainText('מולא מקובץ ההזמנה – יש לבדוק לפני ההוספה');
  const line0 = page.locator('[data-addition-line="0"]');
  await expect(select(line0, 'דגם').locator('option:checked')).toHaveText('TIS');
  await expect(select(line0, 'מידה').locator('option:checked')).toHaveText('45X45');
  await expect(line0.getByRole('spinbutton', { name: 'כמות', exact: true })).toHaveValue('2');
  const unknown = page.locator('[data-addition-line="2"]');
  await expect(unknown.locator('[data-document-line]')).toContainText('כיסא מיוחד דגם X – יש לבחור דגם ומידה');
  await page.getByRole('radio', { name: 'מחסן פיזיותרפיה' }).check();
  await page.getByRole('button', { name: 'הוספת 4 כיסאות' }).click();
  await expect(unknown.getByText('יש לבחור דגם מהרשימה')).toBeVisible();
  await page.getByRole('button', { name: 'הסרת דגם 3' }).click();
  await expect(page.locator('[data-receipt-kept]')).toContainText('קובץ ההזמנה יישמר עם ההוספה');
  await page.getByRole('button', { name: 'הוספת 3 כיסאות' }).click();
  await expect(page.getByRole('heading', { name: 'נוספו 3 כיסאות', level: 1 })).toBeVisible();
});

test('the full single-chair form is still reachable from "הוספת כיסאות"', async ({ page }) => {
  await loginViaApi(page, ADMIN);
  await page.goto('/wheelchairs/add');
  await page.getByRole('link', { name: /הוספת כיסא בודד עם כל הפרטים/ }).click();
  await expect(page).toHaveURL(/\/wheelchairs\/new$/);
  // A new chair: the acquisition date is today by default, and a later date is allowed.
  await expect(page.getByLabel('תאריך רכישה')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByLabel('תאריך רכישה')).not.toHaveAttribute('max', /.+/);
});

test('a private chair from "הוספת כיסאות": the chair form for one chair, its owner chosen', async ({ page }) => {
  await loginViaApi(page, ADMIN);
  await page.goto('/wheelchairs/add');
  await page.getByRole('radio', { name: 'פרטי (של מטופל/ת)' }).check();
  await expect(page.getByText('הבעלים *')).toBeVisible();
  // The fields of the chair form, in this order (2026-12-08).
  const labels = await page.locator('form label').allTextContents();
  const order = ['קוד כיסא', 'דגם', 'מידה', 'תאריך רכישה', 'יצרן', 'הערות'].map((l) => labels.findIndex((t) => t.startsWith(l)));
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((x, y) => x - y)).toEqual(order);
  await expect(page.getByText('מספר סידורי')).toHaveCount(0);
  await expect(page.getByText('משענת')).toHaveCount(0);
});
