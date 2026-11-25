import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { BOARD, loginViaApi, PHYSIO } from './fixtures.ts';

async function openChair(page: Page, code: string) {
  await page.goto(`/wheelchairs?q=${code}`);
  await page.getByRole('link', { name: new RegExp(code) }).filter({ visible: true }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(code);
}

test('print one chair label: preview, a real A4 PDF to download, and printing tips', async ({ page }) => {
  await loginViaApi(page, PHYSIO);
  await openChair(page, 'WC-000008');
  await page.getByRole('link', { name: 'הדפסת מדבקה' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'הדפסת מדבקות' })).toBeVisible();
  await expect(page.getByText('1 מדבקה')).toBeVisible();
  await expect(page.getByRole('list', { name: 'הכיסאות שיודפסו' })).toHaveText('WC-000008');
  await expect(page.getByTestId('label-page-preview')).toBeVisible();
  await expect(page.getByText('גודל אמיתי (100%)')).toBeVisible();
  await expect(page.getByText('חלק קבוע של שלדת הכיסא')).toBeVisible();
  await expect(page.getByText('הקובץ מוכן.')).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'הורדת PDF' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('galgalook-qr-labels.pdf');
  const pdf = readFileSync(await download.path()).toString('latin1');
  expect(pdf.startsWith('%PDF-')).toBe(true);
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
  expect(pdf).toMatch(/\/MediaBox \[0 0 595\.2\d+ 841\.8\d+\]/);

  // "פתיחה להדפסה" opens the PDF in a new tab (the browser's viewer prints it).
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'פתיחה להדפסה' }).click();
  const popup = await popupPromise;
  await popup.close();
  // Opened in a tab, so no "downloaded instead" note.
  await expect(page.getByText('הדפדפן לא אפשר לפתוח חלון חדש', { exact: false })).toHaveCount(0);

  // Starting at label 6 of a used sheet: the 1 label still fits on one page.
  await page.getByLabel('להתחיל ממדבקה מספר').selectOption('6');
  await expect(page).toHaveURL(/start=6/);
  await expect(page.getByText('1 עמוד')).toBeVisible();
});

test('without chairs the print screen explains how to choose them', async ({ page }) => {
  await loginViaApi(page, PHYSIO);
  await page.goto('/labels');
  await expect(page.getByText('לא נבחרו כיסאות להדפסה')).toBeVisible();
  await page.getByRole('link', { name: 'מעבר לרשימת הכיסאות' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'כיסאות גלגלים' })).toBeVisible();
});

test('management cannot print labels (button greyed out, page refused)', async ({ page }) => {
  await loginViaApi(page, BOARD);
  await openChair(page, 'WC-000008');
  await expect(page.getByRole('button', { name: /הדפסת מדבקה/ })).toBeDisabled();
  await page.goto('/labels?chairs=x');
  await expect(page.getByRole('heading', { level: 1, name: 'אין הרשאה' })).toBeVisible();
});
