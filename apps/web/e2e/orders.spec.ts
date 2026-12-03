import { expect, test, type APIRequestContext } from '@playwright/test';
import { ADMIN, loginViaApi, PHYSIO } from './fixtures.ts';

/**
 * Phase 5a – suppliers and orders ("ספירת מלאי והזמנות", computers only, physio manager and
 * management). A request marked "הוזמן" is linked to its order.
 */

test.skip(({ isMobile }) => isMobile, 'the orders screen is for computers (5a)');

const stamp = () => `${Date.now() % 1000000}`;

/** A separate request context (page.request would share the browser's cookies and log it in as the physiotherapist). */
async function physioApi(request: APIRequestContext) {
  const login = await request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: PHYSIO.fullName, password: PHYSIO.password },
  });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const catalogs = await (await request.get('/api/v1/catalogs', { headers })).json();
  const post = async (path: string, data: object) => {
    const res = await request.post(`/api/v1${path}`, { headers, data });
    expect(res.status(), await res.text()).toBeLessThan(400);
    return res.json();
  };
  return { catalogs, post };
}

test('supplier → order with lines and prices → request "הוזמן" linked to it → edit → cancel', async ({ page, request }) => {
  const id = stamp();
  const supplierName = `ספק בדיקה ${id}`;
  await loginViaApi(page, ADMIN);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'ניווט ראשי' }).getByRole('link', { name: 'ספירת מלאי והזמנות' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'ספירת מלאי והזמנות' })).toBeVisible();

  // 1. A supplier.
  await page.getByRole('tab', { name: 'ספקים' }).click();
  await page.getByRole('button', { name: 'הוספת ספק' }).click();
  const supplierDialog = page.getByRole('dialog', { name: 'הוספת ספק' });
  await supplierDialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(supplierDialog.getByText('יש להזין שם ספק')).toBeVisible();
  await supplierDialog.getByLabel('שם הספק').fill(supplierName);
  await supplierDialog.getByLabel('איש קשר').fill('איש קשר הדגמה');
  await supplierDialog.getByLabel('טלפון').fill('03-1234567');
  await supplierDialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(supplierDialog).toBeHidden();
  await expect(page.locator(`[data-supplier-row="${supplierName}"]`)).toContainText('איש קשר הדגמה');

  // 2. An order with two lines; nothing is saved before the errors are fixed.
  await page.getByRole('tab', { name: 'הזמנות' }).click();
  await page.getByRole('button', { name: 'הזמנה חדשה' }).click();
  const dialog = page.getByRole('dialog', { name: 'הזמנה חדשה' });
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(dialog.getByText('יש לבחור ספק')).toBeVisible();
  await dialog.getByLabel('ספק').selectOption({ label: supplierName });
  const line0 = dialog.locator('[data-order-line="0"]');
  await line0.getByLabel('דגם').selectOption({ label: 'כורסא דיאיזה' });
  await line0.getByLabel('מידה').selectOption({ label: '51X40' });
  await line0.getByLabel('כמות').fill('2');
  await line0.getByLabel('יצרן').fill('יצרן הדגמה');
  await line0.getByLabel('מחיר לכיסא (₪)').fill('1200');
  await dialog.getByRole('button', { name: 'הוספת שורה' }).click();
  const line1 = dialog.locator('[data-order-line="1"]');
  await line1.getByLabel('דגם').selectOption({ label: 'TIS' });
  await line1.getByLabel('מידה').selectOption({ label: '40X40' });
  await line1.getByLabel('מחיר לכיסא (₪)').fill('12.345');
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(line1.getByText('מחיר לא תקין')).toBeVisible();
  await line1.getByLabel('מחיר לכיסא (₪)').fill('');
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(dialog).toBeHidden();

  const row = page.locator('[data-order-row]').filter({ hasText: supplierName });
  await expect(row).toContainText('פתוחה');
  await expect(row).toContainText('סה״כ ₪2,400');
  const orderNumber = await row.getAttribute('data-order-row');
  await row.getByRole('link', { name: `הזמנה ${orderNumber}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: `הזמנה ${orderNumber} פתוחה` })).toBeVisible();
  await expect(page.locator('[data-order-lines]')).toContainText('יצרן הדגמה');
  await expect(page.locator('[data-order-total]')).toHaveText('₪2,400');
  const orderUrl = page.url();

  // 3. A physiotherapist's request for the same model + size; the manager marks it "הוזמן" – this order is suggested.
  const { catalogs, post } = await physioApi(request);
  const patient = await post('/patients', {
    firstName: `הזמנה ${id}`,
    lastName: 'בדיקות',
    departmentId: catalogs.departments.find((d: { name: string }) => d.name === 'טופז').id,
    active: true,
    allowDuplicateName: true,
  });
  await post('/chair-requests', {
    patientId: patient.id,
    modelId: catalogs.models.find((m: { name: string }) => m.name === 'כורסא דיאיזה').id,
    seatSizeId: catalogs.seatSizes.find((s: { widthCm: number; depthCm: number }) => s.widthCm === 51 && s.depthCm === 40).id,
    urgency: 7,
  });
  await page.goto('/requests');
  const requestRow = page.locator(`[data-request-row="${patient.displayName}"]`);
  await requestRow.getByRole('button', { name: `פעולות לבקשה של ${patient.displayName}` }).click();
  await page.getByRole('button', { name: 'סימון "הוזמן"' }).click();
  const pick = page.getByRole('dialog', { name: 'סימון "הוזמן"' });
  const choice = pick.locator('[data-order-choice]').filter({ hasText: supplierName });
  await expect(choice.getByRole('radio')).toBeChecked();
  await expect(choice.locator('[data-order-matches]')).toBeVisible();
  await pick.getByRole('button', { name: 'סימון "הוזמן"' }).click();
  await expect(pick).toBeHidden();
  await expect(requestRow.locator('[data-request-order]')).toHaveText(`הזמנה ${orderNumber} · ${supplierName}`);

  // 4. The order lists the request; edit a quantity.
  await page.goto(orderUrl);
  await expect(page.locator(`[data-order-request="${patient.displayName}"]`)).toContainText('הוזמן');
  await page.getByRole('button', { name: 'עריכה' }).click();
  const edit = page.getByRole('dialog', { name: `עריכת הזמנה ${orderNumber}` });
  await edit.locator('[data-order-line="0"]').getByLabel('כמות').fill('3');
  await edit.getByRole('button', { name: 'שמירה' }).click();
  await expect(edit).toBeHidden();
  await expect(page.locator('[data-order-total]')).toHaveText('₪3,600');

  // 5. Cancel: the request stays "הוזמן" (the dialog says so).
  await page.getByRole('button', { name: `פעולות נוספות להזמנה ${orderNumber}` }).click();
  await page.getByRole('button', { name: 'ביטול הזמנה' }).click();
  const cancel = page.getByRole('alertdialog', { name: `ביטול הזמנה ${orderNumber}` });
  await expect(cancel).toContainText('בקשה אחת מחכה להזמנה הזו');
  await cancel.getByLabel('סיבה (רשות)').fill('בדיקה');
  await cancel.getByRole('button', { name: 'ביטול ההזמנה' }).click();
  await expect(page.getByRole('heading', { level: 1, name: `הזמנה ${orderNumber} בוטלה` })).toBeVisible();
  await expect(page.locator('[data-order-cancelled]')).toContainText('בדיקה');
  await expect(page.getByRole('button', { name: 'עריכה' })).toHaveCount(0);
});

test('a physiotherapist has no orders menu item and the address shows "אין הרשאה"', async ({ page }) => {
  await loginViaApi(page, PHYSIO);
  await page.goto('/wheelchairs');
  await expect(page.getByRole('navigation', { name: 'ניווט ראשי' }).getByRole('link', { name: 'ספירת מלאי והזמנות' })).toHaveCount(0);
  await page.goto('/orders');
  await expect(page.getByText('אין הרשאה').first()).toBeVisible();
});
