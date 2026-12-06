import { expect, test } from '@playwright/test';
import { ADMIN, loginViaApi } from './fixtures.ts';

/**
 * Phase 5c – "צילום קבלה" with the test API's fake reader (TIS 45X45 × 2 at ₪950, ריקליינר 40X40 × 1,
 * one line it cannot match, supplier "ספק קבלה הדגמה"). Computers only (the orders screen).
 */

test.skip(({ isMobile }) => isMobile, 'the orders screen is for computers');

/** A real 1×1 PNG ("a photo of the receipt"). */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const photo = { name: 'kabala.png', mimeType: 'image/png', buffer: PNG };

test('a receipt fills the order (supplier, date, models, prices) for checking; the file is kept and can be opened; receiving reads it too', async ({ page, request }) => {
  // The supplier printed on the fake receipt (one per test run – the database starts empty).
  const login = await request.post('/api/v1/auth/login', { headers: { 'x-galgalook-client': 'web' }, data: ADMIN });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  await request.post('/api/v1/suppliers', { headers, data: { name: 'ספק קבלה הדגמה' } });

  await loginViaApi(page, ADMIN);
  await page.goto('/orders');
  await page.getByRole('button', { name: 'הזמנה חדשה' }).click();
  const dialog = page.getByRole('dialog', { name: 'הזמנה חדשה' });
  await expect(dialog.getByText('לצלם רק את הקבלה, בלי פרטי מטופלים')).toBeVisible();
  await dialog.locator('[data-receipt-input]').setInputFiles(photo);

  // Filled for checking – nothing saved yet.
  await expect(dialog.locator('[data-receipt-filled]')).toContainText('מולא מהקבלה – יש לבדוק לפני השמירה');
  await expect(dialog.getByLabel('ספק')).toHaveValue(/.+/);
  await expect(dialog.getByLabel('ספק').locator('option:checked')).toHaveText('ספק קבלה הדגמה');
  await expect(dialog.getByLabel('תאריך ההזמנה')).toHaveValue('2026-12-01');
  const line0 = dialog.locator('[data-order-line="0"]');
  await expect(line0.getByRole('combobox', { name: 'דגם', exact: true }).locator('option:checked')).toHaveText('TIS');
  await expect(line0.getByLabel('מידה').locator('option:checked')).toHaveText('45X45');
  await expect(line0.getByLabel('כמות')).toHaveValue('2');
  await expect(line0.getByLabel('מחיר לכיסא (₪)')).toHaveValue('950');
  await expect(line0.getByText('לפי הקבלה – אפשר לשנות')).toBeVisible();
  // The unknown line asks for a choice; saving is refused until it is fixed.
  const unknown = dialog.locator('[data-order-line="2"]');
  await expect(unknown.locator('[data-receipt-line="choose"]')).toContainText('יש לבחור דגם ומידה');
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(unknown.getByText('יש לבחור דגם מהרשימה')).toBeVisible();
  await dialog.getByRole('button', { name: 'הסרת דגם 3' }).click();
  await expect(dialog.locator('[data-receipt-kept]')).toContainText('הקבלה תישמר עם ההזמנה');
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(dialog).toBeHidden();

  // The order page: the kept receipt opens.
  const row = page.locator('[data-order-row]').filter({ hasText: 'ספק קבלה הדגמה' }).first();
  const orderNumber = await row.getAttribute('data-order-row');
  await row.getByRole('link', { name: `הזמנה ${orderNumber}` }).click();
  const docs = page.locator('[data-order-documents]');
  await expect(docs.getByRole('button')).toHaveCount(1);
  await docs.getByRole('button').click();
  await expect(page.locator('[data-receipt-image]')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'סגירה' }).click();

  // Receiving: the delivery note fills the quantities of the order's models.
  await page.getByRole('button', { name: 'קליטת כיסאות' }).click();
  const receive = page.getByRole('dialog', { name: `קליטת כיסאות – הזמנה ${orderNumber}` });
  await receive.locator('[data-receive-line="0"]').getByLabel('הגיעו עכשיו').fill('0');
  await receive.locator('[data-receipt-input]').setInputFiles(photo);
  await expect(receive.locator('[data-receipt-filled]')).toBeVisible();
  await expect(receive.locator('[data-receive-line="0"]').getByLabel('הגיעו עכשיו')).toHaveValue('2');
  await expect(receive.locator('[data-receive-line="1"]').getByLabel('הגיעו עכשיו')).toHaveValue('1');
  await expect(receive.locator('[data-receipt-note]')).toContainText('כיסא מיוחד דגם X – לא נמצא בהזמנה הזו');
  await receive.getByRole('radio', { name: 'מחסן מבואה' }).check();
  await receive.getByRole('button', { name: 'קליטת 3 כיסאות' }).click();
  await expect(page.getByRole('dialog', { name: 'נקלטו 3 כיסאות' })).toBeVisible();
  await page.getByRole('dialog', { name: 'נקלטו 3 כיסאות' }).getByRole('button', { name: 'סגירה' }).click();
  await expect(page.locator('[data-order-documents]').getByRole('button')).toHaveCount(2);
  await expect(page.locator('[data-order-documents]')).toContainText('קבלה – קליטה');
});
