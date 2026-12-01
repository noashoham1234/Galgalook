import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { ADMIN, BOARD, loginViaApi, PHYSIO } from './fixtures.ts';

/**
 * 4d – chair requests (waiting list) and the bell for every user.
 * Each test makes its own patients and chairs (desktop and phone run in parallel).
 */

/** Desktop and phone run in parallel: each uses its own size, so their requests never match each other's chairs. */
const sizeOf = (testInfo: TestInfo) => (testInfo.project.name === 'phone' ? { w: 45, d: 40, label: '45X40' } : { w: 55, d: 40, label: '55X40' });

async function api(page: Page, testInfo: TestInfo, user = PHYSIO) {
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: user.fullName, password: user.password },
  });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const catalogs = await (await page.request.get('/api/v1/catalogs', { headers })).json();
  const model = catalogs.models.find((m: { name: string }) => m.name === 'כורסא דיאיזה');
  const want = sizeOf(testInfo);
  const size = catalogs.seatSizes.find((s: { widthCm: number; depthCm: number }) => s.widthCm === want.w && s.depthCm === want.d);
  const post = async (path: string, data: object) => {
    const res = await page.request.post(`/api/v1${path}`, { headers, data });
    expect(res.status(), await res.text()).toBeLessThan(400);
    return res.json();
  };
  return {
    model,
    size,
    patient: (firstName: string): Promise<{ id: string; displayName: string }> =>
      post('/patients', {
        firstName,
        lastName: 'בקשות',
        departmentId: catalogs.departments.find((d: { name: string }) => d.name === 'טופז').id,
        active: true,
        allowDuplicateName: true,
      }),
    chair: (): Promise<{ id: string; assetCode: string }> =>
      post('/wheelchairs', {
        modelId: model.id,
        seatSizeId: size.id,
        condition: 'ready',
        storageLocationId: catalogs.locations.find((l: { name: string }) => l.name === 'מחסן קומת כניסה').id,
        manufacturer: '',
        serialNumber: '',
        acquisitionDate: '',
        footrestType: '',
        armrestType: '',
        accessoryIds: [],
        notes: '',
      }),
  };
}

const unique = (testInfo: TestInfo, word: string) => `${word} ${testInfo.project.name === 'phone' ? 'טלפון' : 'מחשב'} ${Date.now() % 100000}`;

async function closeToasts(page: Page) {
  for (const x of await page.getByTestId('toasts').getByRole('button', { name: 'סגירת הודעה' }).all()) await x.click();
}

/** Opens the bell list. */
async function openBell(page: Page) {
  await closeToasts(page);
  await page.getByRole('button', { name: /^התראות/ }).click();
  return page.getByRole('region', { name: 'התראות' });
}

test('request → matching chair → bell → assign with "התקבל"', async ({ page }, testInfo) => {
  const server = await api(page, testInfo);
  const patient = await server.patient(unique(testInfo, 'ממתין'));
  await loginViaApi(page, PHYSIO);

  // 1. "בקשה לכיסא" from the patient page.
  await page.goto(`/patients/${patient.id}`);
  await page.getByRole('button', { name: 'בקשה לכיסא' }).click();
  const dialog = page.getByRole('dialog', { name: `בקשה לכיסא עבור ${patient.displayName}` });
  await dialog.getByRole('button', { name: 'שליחת הבקשה' }).click();
  await expect(dialog.getByText('יש לבחור דגם')).toBeVisible();
  await dialog.getByLabel('דגם').selectOption({ label: 'כורסא דיאיזה' });
  await dialog.getByLabel('מידה').selectOption({ label: sizeOf(testInfo).label });
  await dialog.getByLabel('דחוף').check();
  await dialog.getByLabel(/הערה/).fill('צריך עם משענות רגליים');
  await dialog.getByRole('button', { name: 'שליחת הבקשה' }).click();
  await expect(page.getByTestId('toasts')).toContainText(`הבקשה לכיסא עבור ${patient.displayName} נשמרה`);
  const onPatient = page.locator('[data-request-row]').first();
  await expect(onPatient).toContainText('דחוף');
  await expect(onPatient).toContainText('פתוחה');

  // 2. A matching chair is added → "כיסא מתאים התפנה" in the bell (nothing is assigned by itself).
  const chair = await server.chair();
  await page.reload();
  const bell = await openBell(page);
  const note = bell.getByRole('listitem').filter({ hasText: `כיסא מתאים התפנה: ${chair.assetCode}` });
  await expect(note).toContainText(`לבקשה כורסא דיאיזה · ${sizeOf(testInfo).label} עבור ${patient.displayName} (דחוף)`);
  await note.getByRole('button', { name: 'לדף הכיסא' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${chair.assetCode} – פנוי – מחסן קומת כניסה`);

  // 3. Assign it from the chair page: the request question is there, checked.
  await page.getByRole('button', { name: 'שיוך למטופל/ת' }).click();
  const assign = page.getByRole('dialog', { name: `שיוך ${chair.assetCode} למטופל/ת` });
  await assign.getByLabel('חיפוש מטופל/ת').fill(patient.displayName);
  await assign.getByRole('radio', { name: new RegExp(patient.displayName) }).click();
  await assign.getByRole('button', { name: 'המשך' }).click();
  await expect(assign.getByText('למטופל/ת יש בקשה פתוחה לכיסא')).toBeVisible();
  await expect(assign.getByLabel('לסמן את הבקשה כ"התקבל"')).toBeChecked();
  await expect(assign.getByText('הדגם או המידה של הכיסא שנבחר שונים מהבקשה')).toHaveCount(0);
  await assign.getByRole('button', { name: 'שיוך', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(patient.displayName);

  await page.goto(`/patients/${patient.id}`);
  await expect(page.locator('[data-request-row]').first()).toContainText('התקבל');
});

test('the chair picker shows chairs matching the request first, as a suggestion', async ({ page }, testInfo) => {
  const server = await api(page, testInfo);
  const patient = await server.patient(unique(testInfo, 'התאמה'));
  const chair = await server.chair();
  await loginViaApi(page, PHYSIO);
  await page.goto(`/patients/${patient.id}`);
  await page.getByRole('button', { name: 'בקשה לכיסא' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('דגם').selectOption({ label: 'כורסא דיאיזה' });
  await dialog.getByLabel('מידה').selectOption({ label: sizeOf(testInfo).label });
  await dialog.getByRole('button', { name: 'שליחת הבקשה' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole('button', { name: 'שיוך כיסא' }).click();
  const picker = page.getByRole('dialog', { name: `שיוך כיסא ל${patient.displayName}` });
  const matching = picker.locator('[data-matching]');
  await expect(matching).toContainText(`תואמים לבקשה (דגם ומידה): כורסא דיאיזה · ${sizeOf(testInfo).label}`);
  await expect(matching).toContainText('הצעה לפי הדגם והמידה שבבקשה בלבד – לא המלצה קלינית. ההחלטה שלך.');
  await expect(matching.getByRole('radio', { name: new RegExp(`^${chair.assetCode} ·`) })).toBeVisible();

  // A chair that does not match: a mild warning, and one may continue.
  await picker.getByRole('radiogroup', { name: 'כיסאות פנויים' }).getByRole('radio').first().click();
  await picker.getByRole('button', { name: 'המשך' }).click();
  await expect(picker.getByText('הדגם או המידה של הכיסא שנבחר שונים מהבקשה. אפשר להמשיך.')).toBeVisible();
  await picker.getByRole('button', { name: 'חזרה' }).click();
  await picker.getByRole('button', { name: 'ביטול' }).click();
});

test('the physio manager sees all requests grouped and marks "הוזמן"; the requester is told in the bell', async ({ page, browser }, testInfo) => {
  const server = await api(page, testInfo);
  const patient = await server.patient(unique(testInfo, 'הזמנה'));
  const physioApi = await api(page, testInfo);
  // The physiotherapist asks (through the API, as in the tests above).
  const login = await page.request.post('/api/v1/auth/login', { headers: { 'x-galgalook-client': 'web' }, data: { fullName: PHYSIO.fullName, password: PHYSIO.password } });
  const token = (await login.json()).accessToken;
  const created = await page.request.post('/api/v1/chair-requests', {
    headers: { 'x-galgalook-client': 'web', Authorization: `Bearer ${token}` },
    data: { patientId: patient.id, modelId: physioApi.model.id, seatSizeId: physioApi.size.id, urgent: false },
  });
  expect(created.status()).toBe(201);

  await loginViaApi(page, ADMIN);
  await page.goto('/requests');
  const group = page.getByRole('region', { name: `כורסא דיאיזה ${sizeOf(testInfo).label}` });
  const row = group.locator(`[data-request-row="${patient.displayName}"]`);
  await expect(row).toContainText('ביקש/ה פיזיותרפיסט בדיקות');
  await row.getByRole('button', { name: `פעולות לבקשה של ${patient.displayName}` }).click();
  await page.getByRole('button', { name: 'סימון "הוזמן"' }).click();
  await expect(row).toContainText('הוזמן');

  // The physiotherapist's bell.
  const other = await browser.newContext(testInfo.project.use);
  const physioPage = await other.newPage();
  await loginViaApi(physioPage, PHYSIO);
  await physioPage.goto('/requests');
  await expect(physioPage.getByRole('heading', { level: 1, name: 'בקשות לכיסאות' })).toBeVisible();
  const bell = await openBell(physioPage);
  await expect(bell.getByRole('listitem').filter({ hasText: `עבור ${patient.displayName} סומנה "הוזמן" על ידי מנהלת בדיקות` })).toBeVisible();
  await other.close();
});

test('management sees the waiting list read-only (no new request, no actions)', async ({ page }) => {
  await loginViaApi(page, BOARD);
  await page.goto('/requests');
  await expect(page.getByRole('heading', { level: 1, name: 'בקשות לכיסאות' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'בקשה חדשה' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^פעולות לבקשה של/ })).toHaveCount(0);
  // Everyone has the bell now.
  await expect(page.getByRole('button', { name: /^התראות/ })).toBeVisible();
});
