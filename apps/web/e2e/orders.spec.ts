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

test('supplier → request → order marks it "הוזמן" → last price → new request joins → manual link → smaller quantity → cancel', async ({ page, request }) => {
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

  // 2. A physiotherapist's request BEFORE the order (כורסא דיאיזה 51X40).
  const { catalogs, post } = await physioApi(request);
  const model = catalogs.models.find((m: { name: string }) => m.name === 'כורסא דיאיזה');
  const size = (w: number, d: number) => catalogs.seatSizes.find((s: { widthCm: number; depthCm: number }) => s.widthCm === w && s.depthCm === d);
  const department = catalogs.departments.find((d: { name: string }) => d.name === 'טופז');
  const newPatient = (name: string) => post('/patients', { firstName: `${name} ${id}`, lastName: 'בדיקות', departmentId: department.id, active: true, allowDuplicateName: true });
  const first = await newPatient('ראשון');
  await post('/chair-requests', { patientId: first.id, modelId: model.id, seatSizeId: size(51, 40).id, urgency: 7 });

  // 3. An order with two models; nothing is saved before the errors are fixed. Saving marks the request "הוזמן".
  await page.getByRole('tab', { name: 'הזמנות' }).click();
  await page.getByRole('button', { name: 'הזמנה חדשה' }).click();
  const dialog = page.getByRole('dialog', { name: 'הזמנה חדשה' });
  await expect(dialog.getByText('דגם 1', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('יצרן')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(dialog.getByText('יש לבחור ספק')).toBeVisible();
  await dialog.getByLabel('ספק').selectOption({ label: supplierName });
  const line0 = dialog.locator('[data-order-line="0"]');
  await line0.getByRole('combobox', { name: 'דגם', exact: true }).selectOption({ label: 'כורסא דיאיזה' });
  await line0.getByLabel('מידה').selectOption({ label: '51X40' });
  await line0.getByLabel('כמות').fill('2');
  await line0.getByLabel('מחיר לכיסא (₪)').fill('1200');
  await dialog.getByRole('button', { name: 'הוספת דגם' }).click();
  const line1 = dialog.locator('[data-order-line="1"]');
  await expect(dialog.getByText('דגם 2', { exact: true })).toBeVisible();
  await line1.getByRole('combobox', { name: 'דגם', exact: true }).selectOption({ label: 'TIS' });
  await line1.getByLabel('מידה').selectOption({ label: '40X40' });
  await line1.getByLabel('מחיר לכיסא (₪)').fill('12.345');
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(line1.getByText('מחיר לא תקין')).toBeVisible();
  await line1.getByLabel('מחיר לכיסא (₪)').fill('');
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('toasts')).toContainText('סומנה "הוזמן": בקשה אחת');

  const row = page.locator('[data-order-row]').filter({ hasText: supplierName });
  await expect(row).toContainText('פתוחה');
  await expect(row).toContainText('סה״כ ₪2,400');
  const orderNumber = await row.getAttribute('data-order-row');

  // 4. The price of the same supplier + model + size is filled from this order in a new one.
  await page.getByRole('button', { name: 'הזמנה חדשה' }).click();
  const next = page.getByRole('dialog', { name: 'הזמנה חדשה' });
  await next.getByLabel('ספק').selectOption({ label: supplierName });
  await next.locator('[data-order-line="0"]').getByRole('combobox', { name: 'דגם', exact: true }).selectOption({ label: 'כורסא דיאיזה' });
  await next.locator('[data-order-line="0"]').getByLabel('מידה').selectOption({ label: '51X40' });
  await expect(next.locator('[data-order-line="0"]').getByLabel('מחיר לכיסא (₪)')).toHaveValue('1200');
  await expect(next.getByText(`לפי הזמנה ${orderNumber} – אפשר לשנות`)).toBeVisible();
  await next.getByRole('button', { name: 'ביטול' }).click();

  await row.getByRole('link', { name: `הזמנה ${orderNumber}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: `הזמנה ${orderNumber} פתוחה` })).toBeVisible();
  await expect(page.locator('[data-order-total]')).toHaveText('₪2,400');
  await expect(page.locator('[data-order-linked]')).toHaveText('סומנה "הוזמן": בקשה אחת');
  await expect(page.locator(`[data-order-request="${first.displayName}"]`)).toContainText('הוזמן');
  const orderUrl = page.url();

  // 5. A new request while there is room joins the order by itself; a request of another size is linked by hand.
  const second = await newPatient('שני');
  const joined = await post('/chair-requests', { patientId: second.id, modelId: model.id, seatSizeId: size(51, 40).id, urgency: 3 });
  expect(joined.status).toBe('ordered');
  expect(joined.order.orderNumber).toBe(Number(orderNumber));
  const third = await newPatient('שלישי');
  await post('/chair-requests', { patientId: third.id, modelId: model.id, seatSizeId: size(40, 40).id, urgency: 5 });
  await page.goto('/requests');
  const requestRow = page.locator(`[data-request-row="${third.displayName}"]`);
  await requestRow.getByRole('button', { name: `פעולות לבקשה של ${third.displayName}` }).click();
  await page.getByRole('button', { name: 'סימון "הוזמן"' }).click();
  const pick = page.getByRole('dialog', { name: 'סימון "הוזמן"' });
  await pick.locator('[data-order-choice]').filter({ hasText: supplierName }).getByRole('radio').check();
  await pick.getByRole('button', { name: 'סימון "הוזמן"' }).click();
  await expect(pick).toBeHidden();
  await expect(requestRow.locator('[data-request-order]')).toHaveText(`הזמנה ${orderNumber} · ${supplierName}`);

  // 6. A smaller quantity returns the least urgent extra request to "פתוחה".
  await page.goto(orderUrl);
  await expect(page.locator('[data-order-linked]')).toHaveText('סומנו "הוזמן": 3 בקשות');
  await page.getByRole('button', { name: 'עריכה' }).click();
  const edit = page.getByRole('dialog', { name: `עריכת הזמנה ${orderNumber}` });
  await edit.locator('[data-order-line="0"]').getByLabel('כמות').fill('1');
  await edit.getByRole('button', { name: 'שמירה' }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByTestId('toasts')).toContainText('חזרה ל"פתוחה": בקשה אחת');
  await expect(page.locator('[data-order-total]')).toHaveText('₪1,200');
  await expect(page.locator(`[data-order-request="${second.displayName}"]`)).toHaveCount(0);

  // 7. Cancel: its "הוזמן" requests go back to "פתוחה" (the dialog says so).
  await page.getByRole('button', { name: `פעולות נוספות להזמנה ${orderNumber}` }).click();
  await page.getByRole('button', { name: 'ביטול הזמנה' }).click();
  const cancel = page.getByRole('alertdialog', { name: `ביטול הזמנה ${orderNumber}` });
  await expect(cancel).toContainText('2 בקשות יחזרו ל"פתוחה"');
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
