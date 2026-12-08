import { expect, test, type APIRequestContext } from '@playwright/test';
import { ADMIN, loginViaApi, phoneMenuButton, PHYSIO } from './fixtures.ts';

/**
 * Phase 5d – stocktake. Computer: the manager opens one for a storage room from the menu, ticks a
 * chair, adds one by its code (found elsewhere) and closes it. Phone: a physiotherapist scans with the
 * camera (Chromium's fake camera shows the label of WC-3) in a whole-institution stocktake.
 */

async function apiAs(request: APIRequestContext, user: { fullName: string; password: string }) {
  const login = await request.post('/api/v1/auth/login', { headers: { 'x-galgalook-client': 'web' }, data: user });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  return {
    get: async (path: string) => (await request.get(`/api/v1${path}`, { headers })).json(),
    post: async (path: string, data: object) => {
      const res = await request.post(`/api/v1${path}`, { headers, data });
      expect(res.status(), await res.text()).toBeLessThan(400);
      return res.json();
    },
  };
}

test('computer: open for a storage room, tick, add a chair found elsewhere by its code, close with the summary kept', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'the phone run is the next test');
  const manager = await apiAs(request, ADMIN);
  // A chair the system has in another storage room, to be "found" here.
  const catalogs = await manager.get('/catalogs');
  const otherRoom = catalogs.locations.find((l: { name: string }) => l.name === 'מחסן מבואה');
  const chair = await manager.post('/wheelchairs', {
    modelId: catalogs.models[0].id,
    seatSizeId: catalogs.seatSizes[0].id,
    condition: 'ready',
    storageLocationId: otherRoom.id,
    manufacturer: '',
    serialNumber: '',
    acquisitionDate: '',
    footrestType: '',
    armrestType: '',
    accessoryIds: [],
    notes: '',
  });

  await loginViaApi(page, ADMIN);
  await page.goto('/wheelchairs');
  await page.getByRole('link', { name: 'ספירת מלאי', exact: true }).click();
  await expect(page).toHaveURL(/\/stocktake$/);
  await page.getByRole('button', { name: 'ספירה חדשה' }).click();
  const dialog = page.getByRole('dialog', { name: 'ספירה חדשה' });
  await dialog.getByLabel('מה סופרים?').selectOption({ label: 'מחסן קומת כניסה' });
  await dialog.getByRole('button', { name: 'פתיחת הספירה' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('מחסן קומת כניסה');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('פתוחה');

  // 2026-12-08: each chair not scanned says where the system has it now and its last move; the code opens the chair.
  const first = page.locator('[data-result-section="not_counted"] li').first();
  await expect(first.locator('[data-whereabouts]')).toContainText('לפי המערכת עכשיו: פנוי במחסן קומת כניסה');
  await expect(first.locator('[data-last-move]')).toContainText('תנועה אחרונה:');
  await expect(first.getByRole('link')).toHaveAttribute('href', /\/wheelchairs\//);

  // Tick the first chair that is not counted yet.
  const notCounted = page.locator('[data-result-section="not_counted"] li').first();
  const code = await notCounted.getAttribute('data-stocktake-item');
  // The tick follows the server's answer (a moment later), so click and wait for the row to move.
  await notCounted.getByRole('checkbox').click();
  await expect(page.locator(`[data-result-section="here"] [data-stocktake-item="${code}"]`)).toBeVisible();

  // A chair found here that the system has elsewhere.
  await page.getByLabel('הוספה לפי קוד כיסא').fill(chair.assetCode);
  await page.getByRole('button', { name: 'הוספה', exact: true }).click();
  await expect(page.getByTestId('toasts')).toContainText(`${chair.assetCode} – נמצא במקום אחר`);
  await expect(page.locator(`[data-result-section="elsewhere"] [data-stocktake-item="${chair.assetCode}"]`)).toContainText('לא ברשימה של הספירה');
  await expect(page.locator(`[data-result-section="elsewhere"] [data-stocktake-item="${chair.assetCode}"] [data-whereabouts]`)).toContainText('פנוי במחסן מבואה');

  // Close: the chairs not counted stay "לא נסרק – לבדיקה".
  await page.getByRole('button', { name: 'סגירת הספירה' }).click();
  const close = page.getByRole('alertdialog', { name: 'סגירת הספירה' });
  await expect(close).toContainText('שום כיסא לא מסומן כחסר');
  // The same details in the closing summary.
  await expect(close.locator('[data-close-details]')).toContainText(chair.assetCode);
  await expect(close.locator('[data-close-details]')).toContainText('פנוי במחסן מבואה');
  await close.getByLabel('הערה (רשות)').fill('בדיקה');
  await close.getByRole('button', { name: 'סגירת הספירה' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('נסגרה');
  await expect(page.locator('[data-stocktake-summary]')).toContainText('נמצאו במקום 1');
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await page.getByRole('link', { name: 'חזרה לספירות' }).click();
  await expect(page.locator('[data-stocktake-history] [data-stocktake-row]').first()).toContainText('מחסן קומת כניסה');
});

test('phone: a physiotherapist scans barcodes with the camera in a whole-institution stocktake', async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'camera scanning is for phones');
  const manager = await apiAs(request, ADMIN);
  const opened = await manager.post('/stocktakes', { locationId: null, note: 'ספירה בטלפון' });
  try {
    await loginViaApi(page, PHYSIO);
    await page.goto('/locations');
    await phoneMenuButton(page).click();
    await page.getByRole('link', { name: 'ספירת מלאי' }).click();
    await page.locator(`[data-stocktake-row="${opened.stocktakeNumber}"]`).getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('כל המוסד');
    // Physiotherapists count but never close.
    await expect(page.getByRole('button', { name: 'סגירת הספירה' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'סריקת ברקודים' })).toBeDisabled();
    // The place is a heading with "בחירת מחלקה" / "החלפת מחלקה", which opens the list at once (2026-12-08).
    await page.getByRole('button', { name: 'בחירת מחלקה' }).click();
    await page.getByRole('dialog', { name: 'איפה סופרים עכשיו?' }).getByRole('button', { name: 'מחסן מבואה', exact: true }).click();
    await expect(page.locator('[data-count-current]')).toHaveAttribute('data-count-current', 'מחסן מבואה');
    await expect(page.getByRole('heading', { level: 2, name: 'מחסן מבואה' })).toBeVisible();
    await page.getByRole('button', { name: 'סריקת ברקודים' }).click();
    const scanner = page.getByRole('dialog', { name: /^סריקה – / });
    await expect(scanner.getByRole('heading', { level: 2, name: 'מחסן מבואה' })).toBeVisible();
    // "החלפת מחלקה" inside the scanner opens the list straight away.
    await scanner.getByRole('button', { name: 'החלפת מחלקה' }).click();
    const choose = page.getByRole('dialog', { name: 'איפה סופרים עכשיו?' });
    await expect(choose.getByRole('button', { name: 'ספיר', exact: true })).toBeVisible();
    await choose.getByRole('button', { name: 'מחסן מבואה', exact: true }).click();
    await expect(choose).toHaveCount(0);
    await expect(scanner.locator('[data-scan-results] li').first()).toContainText('WC-3', { timeout: 20_000 });
    await scanner.getByRole('button', { name: 'סיום סריקה' }).click();
    await expect(page.locator('[data-stocktake-item="WC-3"]')).toContainText('נמצא ב');
  } finally {
    await manager.post(`/stocktakes/${opened.id}/close`, {});
  }
});
