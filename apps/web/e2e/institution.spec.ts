import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, BOARD, loginViaApi, PHYSIO } from './fixtures.ts';

/** A small fictional PNG (solid color) – a stand-in for a logo. */
function solidPng(width: number, height: number): Buffer {
  const crc = (buf: Buffer) => {
    let c = ~0;
    for (const byte of buf) {
      c ^= byte;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x40)]);
  const pixels = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', Buffer.alloc(0))]);
}

async function stubPrint(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __printed: number };
    w.__printed = 0;
    window.print = () => {
      w.__printed += 1;
    };
  });
}

test('physio manager: institution settings – name, logo, colors, with a live name-label preview', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one shared settings row: changed by one browser project only');
  await loginViaApi(page, ADMIN);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'ניווט ראשי' }).getByRole('link', { name: 'הגדרות מוסד' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'הגדרות מוסד' })).toBeVisible();

  await page.getByLabel('שם המוסד').fill('בית אבות הדגמה');
  await page.getByLabel('לוגו').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: solidPng(40, 20) });
  await expect(page.getByRole('img', { name: 'לוגו – תצוגה' })).toBeVisible();
  // A file that is not PNG/JPG is refused in Hebrew.
  await page.getByLabel('תמונת רקע').setInputFiles({ name: 'notes.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
  await expect(page.getByText('יש לבחור תמונה מסוג PNG או JPG')).toBeVisible();
  await page.getByLabel('צבע הפס העליון').fill('#336699');

  const preview = page.getByTestId('label-page-preview');
  await expect(preview.locator('rect[fill="#336699"]')).toHaveCount(1);
  await expect(preview.locator('image')).toHaveCount(1); // the logo
  await expect(preview.getByText('HADGAMA PATIENT')).toBeVisible();

  await page.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByText('הגדרות המוסד נשמרו')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('שם המוסד')).toHaveValue('בית אבות הדגמה');
  await expect(page.getByRole('img', { name: 'לוגו – תצוגה' })).toBeVisible();

  // Back to the sample colors (other tests do not depend on them, but keep the data tidy).
  await page.getByRole('button', { name: 'חזרה לצבע המקורי' }).click();
  await page.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByText('הגדרות המוסד נשמרו')).toBeVisible();
});

test('accessories catalog: the physio manager adds and deactivates; a physiotherapist only sees the list', async ({ page }, testInfo) => {
  const name = `כרית בדיקה ${testInfo.project.name}`;
  await loginViaApi(page, ADMIN);
  await page.goto('/admin/accessories');
  await expect(page.getByText('כרית ויסקואלסטית')).toBeVisible();
  await page.getByRole('button', { name: 'הוספת ציוד' }).click();
  const dialog = page.getByRole('dialog', { name: 'הוספת ציוד נלווה' });
  await dialog.getByLabel('שם').fill('כרית ויסקואלסטית');
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(dialog.getByText('כבר קיים ציוד נלווה בשם הזה.')).toBeVisible();
  await dialog.getByLabel('שם').fill(name);
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  const row = page.getByRole('listitem').filter({ hasText: name });
  await expect(row).toContainText('אין כיסאות עם הציוד הזה');
  await row.getByRole('button', { name: `פעולות עבור ${name}` }).click();
  await row.getByRole('button', { name: 'השבתה' }).click();
  await expect(row).toContainText('מושבת');

  const physio = await page.context().browser()!.newContext();
  const physioPage = await physio.newPage();
  await loginViaApi(physioPage, PHYSIO);
  await physioPage.goto('/admin/accessories');
  await expect(physioPage.getByText('כרית ויסקואלסטית')).toBeVisible();
  await expect(physioPage.getByRole('button', { name: /הוספת ציוד/ })).toBeDisabled();
  await expect(physioPage.getByRole('button', { name: /פעולות עבור/ })).toHaveCount(0);
  // Institution settings are for the physio manager only.
  await expect(physioPage.getByRole('link', { name: 'הגדרות מוסד' })).toHaveCount(0);
  await physioPage.goto('/admin/institution');
  await expect(physioPage.getByRole('heading', { level: 1, name: 'אין הרשאה' })).toBeVisible();
  await physio.close();
});

test('English name suggestion, then name labels for a multi-selection: preview and print', async ({ page }, testInfo) => {
  // One demo patient per browser project; both have a chair with accessories.
  const firstName = testInfo.project.name === 'desktop' ? 'מטופל/ת 12' : 'מטופל/ת 13';
  await stubPrint(page);
  await loginViaApi(page, PHYSIO);
  await page.goto('/patients');
  await page.getByLabel('חיפוש').fill(firstName);
  const row = page.getByRole('listitem').filter({ hasText: `הדגמה ${firstName}` });
  await row.getByRole('button', { name: /עריכת/ }).click();
  const dialog = page.getByRole('dialog', { name: /עריכת/ });
  await dialog.getByRole('button', { name: 'הצעת תעתיק לאנגלית' }).click();
  await expect(dialog.getByLabel('שם משפחה באנגלית')).toHaveValue('Hadgama');
  // The suggestion is only a suggestion: corrected by hand.
  await dialog.getByLabel('שם פרטי באנגלית').fill('Patient');
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByText('נשמרו')).toBeVisible();

  await row.getByRole('checkbox', { name: /בחירת/ }).check();
  await expect(page.getByText('נבחר/ה מטופל/ת אחד/ת')).toBeVisible();
  await page.getByRole('button', { name: 'הדפסת מדבקות שם' }).click();
  await expect(page).toHaveURL(/\/labels\?patients=/);
  await expect(page.getByRole('heading', { name: 'מדבקות שם למטופלים' })).toBeVisible();
  const preview = page.getByTestId('label-page-preview');
  await expect(preview.getByText(`הדגמה ${firstName}`)).toBeVisible();
  await expect(preview.getByText('HADGAMA PATIENT')).toBeVisible();
  await expect(preview.getByText(/^ציוד נלווה: /)).toBeVisible();
  await expect(preview.getByText(/^מחלקת /)).toBeVisible();

  await page.getByRole('button', { name: 'הדפסה', exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('print-page')).toHaveCount(1);
  await expect(page.getByTestId('print-page')).toBeVisible();
});

test('management: no institution settings in the menu and no name-label printing', async ({ page }) => {
  await loginViaApi(page, BOARD);
  await page.goto('/patients');
  await expect(page.getByRole('checkbox', { name: /בחירת/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /הדפסת מדבקת שם/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'הגדרות מוסד' })).toHaveCount(0);
});
