import { expect, test } from '@playwright/test';
import { ADMIN, loginViaApi } from './fixtures.ts';

/**
 * Manual name labels (2026-12-06): typed on the print screen, the English filled automatically, printed
 * with the same design – and never sent to the server. Computer and phone.
 */
test('"מדבקה ידנית": Hebrew name → English follows, department, accessory; two labels on one page; the name never leaves the browser', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => {
    const body = r.postData();
    if (body) sent.push(body);
  });
  await loginViaApi(page, ADMIN);
  await page.goto('/labels');
  await page.getByRole('button', { name: /^מדבקות שם/ }).click();
  await page.locator('[data-manual-start]').click();
  let dialog = page.getByRole('dialog', { name: 'מדבקה ידנית' });
  await dialog.getByRole('button', { name: 'הוספה להדפסה' }).click();
  await expect(dialog.getByText('יש להזין שם משפחה')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'שם משפחה', exact: true }).fill('לוי');
  await dialog.getByRole('textbox', { name: 'שם פרטי', exact: true }).fill('דנה');
  await expect(dialog.getByLabel('שם משפחה באנגלית')).toHaveValue(/\S/);
  await expect(dialog.getByLabel('שם פרטי באנגלית')).toHaveValue(/\S/);
  // A correction by hand stays.
  await dialog.getByLabel('שם פרטי באנגלית').fill('Danna');
  await dialog.getByRole('textbox', { name: 'שם פרטי', exact: true }).fill('דנה ');
  await expect(dialog.getByLabel('שם פרטי באנגלית')).toHaveValue('Danna');
  await dialog.getByRole('combobox', { name: 'מחלקה' }).selectOption({ label: 'אודם' });
  const accessory = dialog.locator('[data-manual-accessories] input[type="checkbox"]').first();
  if (await accessory.count()) await accessory.check();
  await dialog.getByRole('button', { name: 'הוספה להדפסה' }).click();
  await expect(dialog).toBeHidden();

  const manual = page.locator('[data-manual-labels]');
  await expect(manual).toContainText('לוי דנה');
  await expect(page.getByText('1 מדבקה · 1 עמוד')).toBeVisible();
  await expect(page.locator('svg text').filter({ hasText: 'DANNA' }).first()).toBeVisible();
  await expect(page.locator('svg text').filter({ hasText: 'מחלקת אודם' }).first()).toBeVisible();

  // A second one: two labels, still one page.
  await page.locator('[data-manual-add]').click();
  dialog = page.getByRole('dialog', { name: 'מדבקה ידנית' });
  await dialog.getByRole('textbox', { name: 'שם משפחה', exact: true }).fill('כהן');
  await dialog.getByRole('textbox', { name: 'שם פרטי', exact: true }).fill('משה');
  await dialog.getByRole('combobox', { name: 'מחלקה' }).selectOption({ label: 'ספיר' });
  await dialog.getByRole('button', { name: 'הוספה להדפסה' }).click();
  await expect(page.getByText('2 מדבקות · 1 עמוד')).toBeVisible();
  await manual.getByRole('button', { name: 'הסרת המדבקה הידנית של כהן משה' }).click();
  await expect(page.getByText('1 מדבקה · 1 עמוד')).toBeVisible();

  expect(sent.some((b) => b.includes('לוי') || b.includes('Danna') || b.includes('משה'))).toBe(false);
});
