import { expect, test, type Page } from '@playwright/test';
import { BOARD, loginViaApi, PHYSIO } from './fixtures.ts';

/** 4b – repairs with photos. Each test makes its own chair (desktop and phone run in parallel). */

/** A real 1×1 PNG: the browser decodes it, shrinks it and sends a JPEG. */
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function newChair(page: Page): Promise<{ id: string; assetCode: string }> {
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: PHYSIO.fullName, password: PHYSIO.password },
  });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const catalogs = await (await page.request.get('/api/v1/catalogs', { headers })).json();
  const res = await page.request.post('/api/v1/wheelchairs', {
    headers,
    data: {
      modelId: catalogs.models[0].id,
      seatSizeId: catalogs.seatSizes[0].id,
      condition: 'ready',
      storageLocationId: catalogs.locations.find((l: { name: string }) => l.name === 'מחסן מבואה').id,
      manufacturer: '',
      serialNumber: '',
      acquisitionDate: '',
      footrestType: '',
      armrestType: '',
      accessoryIds: [],
      notes: '',
    },
  });
  expect(res.status()).toBe(201);
  return res.json();
}

test('"העברה לתיקון" with a note and a photo, then "סיום תיקון" from the maintenance screen', async ({ page, isMobile }) => {
  const chair = await newChair(page);
  await loginViaApi(page, PHYSIO);
  await page.goto(`/wheelchairs/${chair.id}`);
  await page.getByRole('button', { name: 'העברה לתיקון' }).click();
  const dialog = page.getByRole('dialog', { name: `העברת ${chair.assetCode} לתיקון` });
  await expect(dialog.getByText('לצלם את הכיסא בלבד, בלי מטופלים')).toBeVisible();
  // Phones: camera or gallery; computers: one "בחירת תמונות".
  if (isMobile) {
    await expect(dialog.getByRole('button', { name: 'צילום' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'בחירה מהגלריה' })).toBeVisible();
  } else {
    await expect(dialog.getByRole('button', { name: 'בחירת תמונות' })).toBeVisible();
  }
  await dialog.getByLabel('מה התקלה?').fill('ריפוד המושב קרוע');
  await dialog.locator('[data-photo-input="gallery"]').setInputFiles({ name: 'chair.png', mimeType: 'image/png', buffer: PNG_1PX });
  await expect(dialog.getByRole('img', { name: 'תמונה 1' })).toBeVisible();
  // Shrunk on the device: sent as JPEG.
  await expect(dialog.getByRole('img', { name: 'תמונה 1' })).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
  await dialog.getByRole('button', { name: 'העברה לתיקון' }).click();
  await expect(page.getByTestId('toasts')).toContainText(`הכיסא ${chair.assetCode} הועבר לתיקון`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${chair.assetCode} – בתיקון – מחסן מבואה`);

  if (!isMobile) {
    // The repair history with the note and the photo (computers).
    await expect(page.getByText('התקלה: ריפוד המושב קרוע')).toBeVisible();
    await expect(page.getByRole('img', { name: 'תמונה 1 מפתיחת התיקון' })).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
  }

  await page.goto('/maintenance');
  const row = page.locator(`[data-repair-row="${chair.assetCode}"]`);
  await expect(row).toContainText('התקלה: ריפוד המושב קרוע');
  await expect(row).toContainText('נפתח היום');
  await expect(row).toContainText('תמונה אחת');
  await row.getByRole('button', { name: 'סיום תיקון' }).click();
  const close = page.getByRole('dialog', { name: `סיום תיקון של ${chair.assetCode}` });
  await close.getByLabel('מה תוקן?').fill('הוחלף ריפוד');
  await close.getByRole('button', { name: 'סיום תיקון' }).click();
  await expect(row).toHaveCount(0);

  await page.goto(`/wheelchairs/${chair.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${chair.assetCode} – פנוי – מחסן מבואה`);
  await expect(page.getByRole('button', { name: 'העברה לתיקון' })).toBeVisible();
  if (!isMobile) await expect(page.getByText('מה תוקן: הוחלף ריפוד')).toBeVisible();
});

test('the edit form shows the condition but does not change it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'editing is on the computer chair page');
  const chair = await newChair(page);
  await loginViaApi(page, PHYSIO);
  await page.goto(`/wheelchairs/${chair.id}/edit`);
  await expect(page.getByText('משתנה רק דרך "העברה לתיקון" / "סיום תיקון" בדף הכיסא.')).toBeVisible();
  await expect(page.getByLabel('מצב תקינות')).toHaveCount(0);
});

test('management sees the maintenance screen without repair buttons', async ({ page }) => {
  const chair = await newChair(page);
  await loginViaApi(page, BOARD);
  await page.goto('/maintenance');
  await expect(page.getByRole('heading', { level: 1, name: 'תחזוקה' })).toBeVisible();
  await expect(page.locator('[data-repair-row]').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'סיום תיקון' })).toHaveCount(0);
  await page.goto(`/wheelchairs/${chair.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(chair.assetCode);
  await expect(page.getByRole('button', { name: /העברה לתיקון|סיום תיקון/ })).toHaveCount(0);
});
