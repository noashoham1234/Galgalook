import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { ADMIN, BOARD, loginViaApi, phoneMenuButton, PHYSIO } from './fixtures.ts';

/**
 * 4d – chair requests (waiting list) and the bell for every user.
 * Each test makes its own patients and chairs (desktop and phone run in parallel).
 */

// The tests of one project share a model + size (a chair made by one would answer another's request):
// in this file they run one after the other (the two projects still run side by side).
test.describe.configure({ mode: 'default' });

/** Desktop and phone run in parallel: each uses its own size, so their requests never match each other's chairs. */
const sizeOf = (testInfo: TestInfo) => (testInfo.project.name === 'phone' ? { w: 45, d: 40, label: '45X40' } : { w: 55, d: 40, label: '55X40' });

async function api(page: Page, testInfo: TestInfo, user = PHYSIO) {
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: user.fullName, password: user.password },
  });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const catalogs = await (await page.request.get('/api/v1/catalogs', { headers })).json();
  const model = catalogs.models.find((m: { name: string }) => m.name === 'כורסת דיאליזה');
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

test('request → "נשלחה בקשה לכיסא" → matching chair → bell → "שיוך ל…" (the request stays as it is)', async ({ page }, testInfo) => {
  const server = await api(page, testInfo);
  const patient = await server.patient(unique(testInfo, 'ממתין'));
  await loginViaApi(page, PHYSIO);

  // 1. "בקשה לכיסא" from the patient page: the patient is known, so straight to model, size, urgency.
  await page.goto(`/patients/${patient.id}`);
  await page.getByRole('button', { name: 'בקשה לכיסא' }).click();
  const dialog = page.getByRole('dialog', { name: `בקשה לכיסא עבור ${patient.displayName}` });
  // Urgency 1–10, default 5.
  await expect(dialog.getByRole('radio', { name: '5', exact: true })).toBeChecked();
  await dialog.getByRole('button', { name: 'שליחת הבקשה' }).click();
  await expect(dialog.getByText('יש לבחור דגם')).toBeVisible();
  // The first field with an error gets the cursor.
  await expect(dialog.getByLabel('דגם')).toBeFocused();
  await dialog.getByLabel('דגם').selectOption({ label: 'כורסת דיאליזה' });
  await dialog.getByLabel('מידה').selectOption({ label: sizeOf(testInfo).label });
  await dialog.getByRole('radio', { name: '9', exact: true }).check({ force: true });
  await dialog.getByLabel(/הערה/).fill('צריך עם משענות רגליים');
  await dialog.getByRole('button', { name: 'שליחת הבקשה' }).click();
  await expect(page.getByTestId('toasts')).toContainText(`הבקשה לכיסא עבור ${patient.displayName} נשלחה`);
  const onPatient = page.locator('[data-request-row]').first();
  await expect(onPatient).toContainText('דחיפות 9');
  await expect(onPatient).toContainText('פתוחה');
  // Nobody answered yet: the tag instead of "שיוך כיסא".
  const tag = page.locator('[data-request-sent]');
  await expect(tag).toContainText('נשלחה בקשה לכיסא');
  await expect(tag).toContainText('דחיפות 9');
  await expect(page.getByRole('button', { name: 'שיוך כיסא' })).toHaveCount(0);

  // 2. A matching chair is added → "כיסא מתאים התפנה" in the bell (nothing is assigned by itself).
  const chair = await server.chair();
  await page.reload();
  // A "כיסא מתאים התפנה" notification was sent for the request: it counts as answered.
  await expect(page.locator('[data-request-sent]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'שיוך כיסא' })).toBeVisible();
  const bell = await openBell(page);
  const note = bell.getByRole('listitem').filter({ hasText: `כיסא מתאים התפנה: ${chair.assetCode}` });
  await expect(note).toContainText(`לבקשה כורסת דיאליזה · ${sizeOf(testInfo).label} עבור ${patient.displayName} (דחיפות 9)`);
  await expect(note.getByRole('button', { name: 'לדף הכיסא' })).toBeVisible();

  // 3. "שיוך ל…" opens the confirmation with this chair and this patient; the request is mentioned, never marked (2026-12-08).
  await note.getByRole('button', { name: `שיוך ל${patient.displayName}` }).click();
  const assign = page.getByRole('dialog', { name: /^שיוך כיסא ל/ });
  await expect(assign.locator("[data-chain]")).toContainText(chair.assetCode);
  await expect(assign).toContainText(patient.displayName);
  await expect(assign.locator('[data-request-note]')).toContainText('למטופל/ת יש בקשה לכיסא');
  await expect(assign.getByRole('checkbox')).toHaveCount(0);
  await expect(assign.getByText('הדגם או המידה של הכיסא שנבחר שונים מהבקשה')).toHaveCount(0);
  await assign.getByRole('button', { name: 'אישור', exact: true }).click();
  await expect(page.getByTestId('toasts')).toContainText(`הכיסא שויך: ${chair.assetCode} – `, { timeout: 10_000 });

  await page.goto(`/patients/${patient.id}`);
  await expect(page.locator('[data-request-row]').first()).toContainText('פתוחה');
});

test('"אין כיסא מתאים? בקשה לכיסא" in the assign dialog: the request form opens with the filters; the tag can be opened and cancelled', async ({
  page,
}, testInfo) => {
  const server = await api(page, testInfo);
  const patient = await server.patient(unique(testInfo, 'מהשיוך'));
  await loginViaApi(page, PHYSIO);
  await page.goto(`/patients/${patient.id}`);
  await page.getByRole('button', { name: 'שיוך כיסא' }).click();
  const picker = page.getByRole('dialog', { name: `שיוך כיסא ל${patient.displayName}` });
  // "המשך" without a chair: the error is shown and scrolled to.
  await picker.getByRole('button', { name: 'המשך' }).click();
  await expect(picker.getByText('יש לבחור כיסא')).toBeVisible();
  await picker.getByLabel('דגם').selectOption({ label: 'כורסת דיאליזה' });
  await picker.getByLabel('מידה').selectOption({ label: sizeOf(testInfo).label });
  await picker.getByLabel('חיפוש כיסא').fill('אין כיסא כזה בכלל');
  // Nothing found: the request is the main button.
  await expect(picker.locator('[data-no-chairs]')).toBeVisible();
  await picker.locator('[data-no-chairs]').getByRole('button', { name: 'בקשה לכיסא' }).click();
  const request = page.getByRole('dialog', { name: `בקשה לכיסא עבור ${patient.displayName}` });
  await expect(request.getByLabel('דגם')).toHaveValue(server.model.id);
  await expect(request.getByLabel('מידה')).toHaveValue(server.size.id);
  await request.getByRole('button', { name: 'שליחת הבקשה' }).click();
  await expect(request).toHaveCount(0);

  // The tag with model · size · urgency; opening it shows the request with "שיוך בכל זאת" / "ביטול הבקשה".
  const tag = page.locator('[data-request-sent]');
  await expect(tag).toContainText(`כורסת דיאליזה · ${sizeOf(testInfo).label}`);
  await expect(tag).toContainText('דחיפות 5');
  await tag.click();
  const details = page.getByRole('dialog', { name: `הבקשה לכיסא עבור ${patient.displayName}` });
  await expect(details.getByRole('button', { name: 'שיוך בכל זאת' })).toBeVisible();
  await details.getByRole('button', { name: 'ביטול הבקשה' }).click();
  await page.getByRole('alertdialog', { name: 'ביטול הבקשה' }).getByRole('button', { name: 'ביטול הבקשה' }).click();
  await expect(page.getByTestId('toasts')).toContainText('הבקשה בוטלה');
  await expect(page.locator('[data-request-sent]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'שיוך כיסא' })).toBeVisible();
});

test('the chair picker shows chairs matching the request first, as a suggestion', async ({ page }, testInfo) => {
  const server = await api(page, testInfo);
  const patient = await server.patient(unique(testInfo, 'התאמה'));
  await server.chair();
  await loginViaApi(page, PHYSIO);
  await page.goto(`/patients/${patient.id}`);
  await page.getByRole('button', { name: 'בקשה לכיסא' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('דגם').selectOption({ label: 'כורסת דיאליזה' });
  await dialog.getByLabel('מידה').selectOption({ label: sizeOf(testInfo).label });
  await dialog.getByRole('button', { name: 'שליחת הבקשה' }).click();
  await expect(dialog).toHaveCount(0);

  // An older free chair of this size may already have answered the request; otherwise the tag leads to it.
  const tag = page.locator('[data-request-sent]');
  if (await tag.count()) {
    await tag.click();
    await page.getByRole('button', { name: 'שיוך בכל זאת' }).click();
  } else {
    await page.getByRole('button', { name: 'שיוך כיסא' }).click();
  }
  const picker = page.getByRole('dialog', { name: `שיוך כיסא ל${patient.displayName}` });
  const matching = picker.locator('[data-matching]');
  await expect(matching).toContainText(`תואמים לבקשה (דגם ומידה): כורסת דיאליזה · ${sizeOf(testInfo).label}`);
});

test('the full flow (2026-12-08): new request → the manager bell → "הוזמן" → a new chair → "התקבל" → the requester assigns from the bell', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'one run is enough – "הוספת כיסאות" is the same screen');
  const server = await api(page, testInfo);
  const patient = await server.patient(unique(testInfo, 'הזמנה'));
  const physioApi = await api(page, testInfo);
  // The physiotherapist asks (through the API, as in the tests above).
  const login = await page.request.post('/api/v1/auth/login', { headers: { 'x-galgalook-client': 'web' }, data: { fullName: PHYSIO.fullName, password: PHYSIO.password } });
  const token = (await login.json()).accessToken;
  const created = await page.request.post('/api/v1/chair-requests', {
    headers: { 'x-galgalook-client': 'web', Authorization: `Bearer ${token}` },
    data: { patientId: patient.id, modelId: physioApi.model.id, seatSizeId: physioApi.size.id, urgency: 6 },
  });
  expect(created.status()).toBe(201);

  await loginViaApi(page, ADMIN);
  // "בקשה חדשה לכיסא" in the manager's bell → "לבקשה" opens the requests screen at that request.
  await page.goto('/');
  const managerBell = await openBell(page);
  const newNotice = managerBell.getByRole('listitem').filter({ hasText: `בקשה חדשה לכיסא: כורסת דיאליזה · ${sizeOf(testInfo).label} עבור ${patient.displayName}` });
  await expect(newNotice).toContainText('דחיפות 6');
  await newNotice.getByRole('button', { name: 'לבקשה' }).click();
  await expect(page).toHaveURL(/\/requests\?request=/);
  const group = page.getByRole('region', { name: `כורסת דיאליזה ${sizeOf(testInfo).label}` });
  const row = group.locator(`[data-request-row="${patient.displayName}"]`);
  await expect(row).toHaveAttribute('data-highlight', 'true');
  await expect(row).toContainText('ביקש/ה פיזיותרפיסט בדיקות');
  await expect(row).toContainText('דחיפות 6');
  await row.getByRole('button', { name: `פעולות לבקשה של ${patient.displayName}` }).click();
  await page.getByRole('button', { name: 'סימון "הוזמן"' }).click();
  await expect(row).toContainText('הוזמן');

  // "היסטוריה": the handled request with its status and date; the summary counts it per model and size.
  await page.getByRole('tab', { name: 'היסטוריה' }).click();
  await expect(page.locator('[data-history-rows] li').filter({ hasText: patient.displayName })).toContainText('הוזמן');
  const summaryRow = page.locator('[data-history-summary] tr').filter({ hasText: `כורסת דיאליזה · ${sizeOf(testInfo).label}` });
  await expect(summaryRow).toBeVisible();
  await page.getByRole('tab', { name: 'בקשות פתוחות' }).click();

  // The physiotherapist's bell.
  const other = await browser.newContext(testInfo.project.use);
  const physioPage = await other.newPage();
  await loginViaApi(physioPage, PHYSIO);
  await physioPage.goto('/locations');
  const bell = await openBell(physioPage);
  const notice = bell.getByRole('listitem').filter({ hasText: `עבור ${patient.displayName} סומנה "הוזמן" על ידי מנהלת בדיקות` });
  await expect(notice).toBeVisible();
  // A physiotherapist has no requests screen (2026-12-02): the notice leads to the patient.
  await notice.getByRole('button', { name: 'לדף המטופל/ת' }).click();
  await expect(physioPage).toHaveURL(new RegExp(`/patients/${patient.id}$`));
  // Read = handled: the notice is gone from the bell (after the 4R review).
  const bellAgain = await openBell(physioPage);
  await expect(bellAgain.getByRole('listitem').filter({ hasText: `עבור ${patient.displayName} סומנה "הוזמן"` })).toHaveCount(0);

  // The ordered chair arrives: "הוספת כיסאות" marks the request "התקבל".
  await page.goto('/wheelchairs/add');
  const line = page.locator('[data-addition-line="0"]');
  await line.getByRole('combobox', { name: 'דגם', exact: true }).selectOption({ label: 'כורסת דיאליזה' });
  await line.getByRole('combobox', { name: 'מידה', exact: true }).selectOption({ label: sizeOf(testInfo).label });
  await page.getByRole('radio', { name: 'מחסן מבואה' }).check();
  await page.getByRole('button', { name: 'הוספת כיסא אחד' }).click();
  await expect(page.locator('[data-requests-received]')).toContainText('סומנה "התקבל": בקשה אחת');
  const code = ((await page.locator('[data-addition-codes]').textContent()) ?? '').trim();

  // The requester: "הכיסא שביקשת הגיע" with "שיוך ל…" – a confirmation, then saved.
  await physioPage.reload();
  const arrivedBell = await openBell(physioPage);
  const arrived = arrivedBell.getByRole('listitem').filter({ hasText: `הכיסא שביקשת הגיע: ${code}` });
  await expect(arrived).toContainText(patient.displayName);
  await arrived.getByRole('button', { name: `שיוך ל${patient.displayName}` }).click();
  const assign = physioPage.getByRole('dialog', { name: /^שיוך כיסא ל/ });
  await expect(assign.locator('[data-chain]')).toContainText(code);
  await assign.getByRole('button', { name: 'אישור', exact: true }).click();
  await expect(physioPage.getByTestId('toasts')).toContainText(`הכיסא שויך: ${code} – `, { timeout: 20_000 });
  await other.close();
});

test('management handles requests (2026-12-02) but creates none', async ({ page }) => {
  await loginViaApi(page, BOARD);
  await page.goto('/requests');
  await expect(page.getByRole('heading', { level: 1, name: 'בקשות לכיסאות' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'בקשה חדשה' })).toHaveCount(0);
  // Everyone has the bell now.
  await expect(page.getByRole('button', { name: /^התראות/ })).toBeVisible();
});

test('phone (2026-12-08): the physio manager handles requests from the menu – "הוזמן", "התקבל", cancel, history – on a narrow screen', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'the phone menu and a narrow screen');
  const setup = await api(page, testInfo);
  const received = await setup.patient(unique(testInfo, 'מתקבל'));
  const cancelled = await setup.patient(unique(testInfo, 'מבוטל'));
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: PHYSIO.fullName, password: PHYSIO.password },
  });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  for (const p of [received, cancelled]) {
    const res = await page.request.post('/api/v1/chair-requests', {
      headers,
      data: { patientId: p.id, modelId: setup.model.id, seatSizeId: setup.size.id, urgency: 5, note: '' },
    });
    expect(res.status(), await res.text()).toBeLessThan(400);
  }

  // A physiotherapist: no "בקשות לכיסאות" in the phone menu.
  await loginViaApi(page, PHYSIO);
  await page.goto('/locations');
  await phoneMenuButton(page).click();
  await expect(page.getByRole('dialog', { name: 'תפריט' }).getByRole('link', { name: 'בקשות לכיסאות' })).toHaveCount(0);

  // The physio manager: from the menu (group "כלים").
  await loginViaApi(page, ADMIN);
  await page.goto('/locations');
  await phoneMenuButton(page).click();
  await page.getByRole('dialog', { name: 'תפריט' }).getByRole('link', { name: 'בקשות לכיסאות' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'בקשות לכיסאות' })).toBeVisible();

  const row = (p: { displayName: string }) => page.locator(`[data-request-row="${p.displayName}"]`);
  const act = async (p: { displayName: string }, item: string) => {
    await closeToasts(page);
    await row(p).getByRole('button', { name: `פעולות לבקשה של ${p.displayName}` }).click();
    await page.locator('[data-action-menu]').getByRole('button', { name: item }).click();
  };
  await act(received, 'סימון "הוזמן"');
  await expect(row(received)).toContainText('הוזמן');
  await act(received, 'סימון "התקבל"');
  await expect(row(received)).toHaveCount(0);
  await act(cancelled, 'ביטול הבקשה');
  await page.getByRole('alertdialog', { name: 'ביטול הבקשה' }).getByRole('button', { name: 'ביטול הבקשה', exact: true }).click();
  await expect(row(cancelled)).toHaveCount(0);

  // History: both rows and the summary, nothing wider than the screen.
  await page.getByRole('tab', { name: 'היסטוריה' }).click();
  const history = page.locator('[data-history-rows]');
  await expect(history).toContainText(received.displayName);
  await expect(history).toContainText(cancelled.displayName);
  await expect(page.locator('[data-history-summary]')).toContainText(sizeOf(testInfo).label);
  const fits = await page.evaluate(() => {
    const table = document.querySelector('[data-history-summary]')!;
    // A one-word heading ("הוזמנו", "בוטלו") stays on one line – never broken inside the word.
    const brokenWords = [...table.querySelectorAll('th')]
      .filter((th) => !th.textContent!.trim().includes(' '))
      .filter((th) => {
        const range = document.createRange();
        range.selectNodeContents(th);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1;
      })
      .map((th) => th.textContent);
    return {
      page: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      table: table.scrollWidth <= table.parentElement!.clientWidth,
      brokenWords,
    };
  });
  expect(fits).toEqual({ page: true, table: true, brokenWords: [] });
  if (process.env.SCREENSHOTS_DIR) await page.screenshot({ path: `${process.env.SCREENSHOTS_DIR}/requests-phone-history-data.png`, fullPage: true });
});
