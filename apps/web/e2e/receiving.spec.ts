import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { ADMIN, loginViaApi, PHYSIO } from './fixtures.ts';

/**
 * Phase 5b – receiving chairs: from an order (with the "more than ordered" warning, a serial number,
 * the barcodes and the requester's bell) and without an order (a donation of 30 chairs at once).
 * Computers only (the orders screen is for computers).
 */

test.skip(({ isMobile }) => isMobile, 'the orders screen is for computers (5b)');

const stamp = () => `${Date.now() % 1000000}`;

/** Logs in through a separate request context (page.request would switch the page's session). */
async function apiAs(request: APIRequestContext, user: { fullName: string; password: string }) {
  const login = await request.post('/api/v1/auth/login', { headers: { 'x-galgalook-client': 'web' }, data: user });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const catalogs = await (await request.get('/api/v1/catalogs', { headers })).json();
  const post = async (path: string, data: object) => {
    const res = await request.post(`/api/v1${path}`, { headers, data });
    expect(res.status(), await res.text()).toBeLessThan(400);
    return res.json();
  };
  return { catalogs, post };
}

async function openBell(page: Page) {
  for (const x of await page.getByTestId('toasts').getByRole('button', { name: 'סגירת הודעה' }).all()) await x.click();
  await page.getByRole('button', { name: /^התראות/ }).click();
  return page.getByRole('region', { name: 'התראות' });
}

test('order → receiving with a warning and a serial number → barcodes → the requester is told in the bell', async ({ page, request, browser }) => {
  const id = stamp();
  const manager = await apiAs(request, ADMIN);
  const physio = await apiAs(request, PHYSIO);
  const { catalogs } = manager;
  // Its own model, so the orders test (כורסא דיאיזה) never takes this test's requests (they run in parallel).
  const model = catalogs.models.find((m: { name: string }) => m.name === 'כורסא גריאטרית מרופדת');
  const size = catalogs.seatSizes.find((s: { widthCm: number; depthCm: number }) => s.widthCm === 51 && s.depthCm === 40);
  const supplierName = `ספק קליטה ${id}`;
  const suppliers = await manager.post('/suppliers', { name: supplierName });
  const supplier = suppliers.find((s: { name: string }) => s.name === supplierName);
  const order = await manager.post('/orders', {
    supplierId: supplier.id,
    orderedOn: '2026-12-01',
    lines: [{ modelId: model.id, seatSizeId: size.id, quantity: 3 }],
  });
  const patient = await physio.post('/patients', {
    firstName: `קליטה ${id}`,
    lastName: 'בדיקות',
    departmentId: catalogs.departments.find((d: { name: string }) => d.name === 'טופז').id,
    active: true,
    allowDuplicateName: true,
  });
  // Created after the order: it is marked "הוזמן" with it automatically (2026-12-06).
  const req = await physio.post('/chair-requests', { patientId: patient.id, modelId: model.id, seatSizeId: size.id, urgency: 6 });
  expect(req.order?.id).toBe(order.id);

  await loginViaApi(page, ADMIN);
  await page.goto('/orders?tab=receiving');
  await page.locator(`[data-waiting-order="${order.orderNumber}"]`).getByRole('button', { name: 'קליטה' }).click();
  const dialog = page.getByRole('dialog', { name: `קליטת כיסאות – הזמנה ${order.orderNumber}` });
  const quantity = dialog.locator('[data-receive-line="0"]').getByLabel('הגיעו עכשיו');
  await expect(quantity).toHaveValue('3');

  // Nothing is saved without a storage room; more than ordered asks first.
  await quantity.fill('4');
  await dialog.getByRole('button', { name: 'קליטת 4 כיסאות' }).click();
  await expect(dialog.getByText('יש לבחור מחסן')).toBeVisible();
  await dialog.getByRole('radio', { name: 'מחסן מבואה' }).check();
  await dialog.getByRole('button', { name: 'קליטת 4 כיסאות' }).click();
  await expect(dialog.locator('[data-receive-confirm="over"]')).toContainText('הוזמנו 3, כבר התקבלו 0, עכשיו 4');
  await dialog.getByRole('button', { name: 'חזרה לתיקון' }).click();
  await quantity.fill('3');

  await dialog.locator('[data-serials] summary').click();
  await dialog.getByLabel(/^מספר סידורי לכיסא 1/).fill(`E2E-${id}`);
  await dialog.getByRole('button', { name: 'קליטת 3 כיסאות' }).click();

  const done = page.getByRole('dialog', { name: 'נקלטו 3 כיסאות' });
  await expect(done.locator('[data-receipt-codes]')).toContainText('WC-');
  await expect(done.locator('[data-receipt-notified]')).toContainText('הכיסא שהוזמן הגיע');
  await done.getByRole('button', { name: 'הדפסת ברקודים' }).click();
  await expect(page).toHaveURL(/\/labels\?chairs=/);
  await expect(page.getByRole('button', { name: /^הסרת WC-\d+ מההדפסה$/ })).toHaveCount(3);

  // The order is received in full and lists the receiving.
  await page.goto(`/orders/${order.id}`);
  await expect(page.getByRole('heading', { level: 1, name: `הזמנה ${order.orderNumber} התקבלה` })).toBeVisible();
  await expect(page.locator('[data-order-receipts] li')).toHaveCount(1);
  await expect(page.locator('[data-order-lines]')).toContainText('3');

  // The physiotherapist who asked: "הכיסא שהוזמן הגיע" in the bell, with "שיוך ל…"; the request is still "הוזמן".
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const physioPage = await context.newPage();
  await loginViaApi(physioPage, PHYSIO);
  await physioPage.goto('/wheelchairs');
  const bell = await openBell(physioPage);
  const notice = bell.getByRole('listitem').filter({ hasText: 'הכיסא שהוזמן הגיע' }).filter({ hasText: patient.displayName });
  await expect(notice).toHaveCount(1);
  await expect(notice.getByRole('button', { name: `שיוך ל${patient.displayName}` })).toBeVisible();
  await context.close();
});

test('without an order: a donation of 30 chairs at once, each with its own code, then the barcodes', async ({ page }) => {
  await loginViaApi(page, ADMIN);
  await page.goto('/orders?tab=receiving');
  await page.getByRole('button', { name: 'קליטה בלי הזמנה' }).click();
  const dialog = page.getByRole('dialog', { name: 'קליטה בלי הזמנה' });
  await dialog.getByRole('radio', { name: 'אחר' }).check();
  await dialog.getByLabel('דגם').selectOption({ label: 'TIS' });
  await dialog.getByLabel('מידה').selectOption({ label: '55X40' });
  await dialog.getByLabel('כמות').fill('30');
  await dialog.getByRole('radio', { name: 'מחסן קומת כניסה' }).check();
  await dialog.getByRole('button', { name: 'קליטת 30 כיסאות' }).click();
  // "אחר" needs a note.
  await expect(dialog.getByText('במקור "אחר" יש לכתוב מאיפה הגיעו הכיסאות')).toBeVisible();
  await dialog.getByRole('radio', { name: 'תרומה' }).check();
  await dialog.getByRole('button', { name: 'קליטת 30 כיסאות' }).click();

  const done = page.getByRole('dialog', { name: 'נקלטו 30 כיסאות' });
  await expect(done.locator('[data-receipt-codes]')).toContainText('WC-');
  await done.getByRole('button', { name: 'סגירה' }).click();
  const row = page.locator('[data-receipts-list] li').first();
  await expect(row).toContainText('תרומה');
  await expect(row).toContainText('TIS · 55X40 × 30');
  await row.getByRole('button', { name: 'הדפסת ברקודים' }).click();
  await expect(page.getByRole('button', { name: /^הסרת WC-\d+ מההדפסה$/ })).toHaveCount(30);
});
