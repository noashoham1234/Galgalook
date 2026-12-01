import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { BOARD, loginViaApi, PHYSIO } from './fixtures.ts';

/**
 * 4c – the assignment board, since 2026-12-01 inside each department page (לשם here):
 * drag and drop on a computer (always with a confirmation), the ⋮ menu as the keyboard /
 * phone alternative, management read-only. The old address /assignments goes to the places.
 * Every test makes its own chairs and patients (desktop and phone run in parallel).
 */

async function api(page: Page) {
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: PHYSIO.fullName, password: PHYSIO.password },
  });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const call = async <T>(path: string, data: object): Promise<T> => {
    const res = await page.request.post(`/api/v1${path}`, { headers, data });
    expect(res.status(), await res.text()).toBeLessThan(400);
    return (await res.json()) as T;
  };
  const catalogs = (await (await page.request.get('/api/v1/catalogs', { headers })).json()) as {
    models: Array<{ id: string; name: string }>;
    seatSizes: Array<{ id: string }>;
    departments: Array<{ id: string; name: string }>;
    locations: Array<{ id: string; name: string }>;
  };
  const departmentId = catalogs.departments.find((d) => d.name === 'לשם')!.id;
  return {
    departmentId,
    chair: () =>
      call<{ id: string; assetCode: string }>('/wheelchairs', {
        modelId: catalogs.models.find((m) => m.name === 'TIS')!.id,
        seatSizeId: catalogs.seatSizes[0]!.id,
        condition: 'ready',
        storageLocationId: catalogs.locations.find((l) => l.name === 'מחסן פיזיותרפיה')!.id,
        manufacturer: '',
        serialNumber: '',
        acquisitionDate: '',
        footrestType: '',
        armrestType: '',
        accessoryIds: [],
        notes: '',
      }),
    patient: (lastName: string, firstName: string) =>
      call<{ id: string; displayName: string }>('/patients', {
        firstName,
        lastName,
        departmentId: catalogs.departments.find((d) => d.name === 'לשם')!.id,
        active: true,
        allowDuplicateName: true,
      }),
    assign: (wheelchairId: string, patientId: string) => call('/assignments', { wheelchairId, patientId }),
  };
}

/** A last name shared by this test's patients, so the board search shows only them. */
const family = (testInfo: TestInfo) => `לוח${testInfo.project.name === 'phone' ? 'טלפון' : 'מחשב'}${Date.now() % 1_000_000}`;

/** A real mouse drag (dnd-kit starts after the pointer moved a few pixels). */
async function drag(page: Page, source: Locator, target: Locator) {
  await source.scrollIntoViewIfNeeded();
  const s = (await source.boundingBox())!;
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width / 2 + 12, s.y + s.height / 2 + 12, { steps: 4 });
  const t = (await target.boundingBox())!;
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 15 });
  await page.mouse.up();
  // dnd-kit ignores clicks for 50 ms after a drop (so the drop is not also a click on the chair).
  // A person never clicks that fast; the test waits a little before pressing the dialog's buttons.
  await page.waitForTimeout(150);
}

const card = (page: Page, name: string) => page.locator(`[data-patient-card="${name}"]`);
const chip = (page: Page, code: string) => page.locator(`[data-chair-chip="${code}"]`);
const toasts = (page: Page) => page.getByTestId('toasts');
/** Closes the messages (they cover the bottom of the board for 8 seconds). */
async function closeToasts(page: Page) {
  for (const x of await toasts(page).getByRole('button', { name: 'סגירת הודעה' }).all()) await x.click();
}

async function openBoard(page: Page, departmentId: string, lastName: string, chairCode?: string) {
  await page.goto(`/locations/department/${departmentId}`);
  // The first visit loads the board's code (drag library) – allow for a busy test machine.
  await expect(page.getByRole('heading', { level: 1, name: 'לשם' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 2, name: 'מטופלי המחלקה' })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel('חיפוש מטופל/ת').fill(lastName);
  // Wait until the searches have filtered the lists: a drag must start where the chair IS,
  // not where it was a moment ago in the longer list.
  await expect(page.locator('[data-patient-card]').first()).toBeVisible();
  await expect(page.locator('[data-patient-card]').filter({ hasNotText: lastName })).toHaveCount(0);
  if (chairCode) {
    await page.getByLabel('חיפוש כיסא').fill(chairCode);
    await expect(page.getByRole('list', { name: 'כיסאות פנויים' }).locator('[data-chair-chip]')).toHaveCount(1);
  }
}

test('drag a free chair onto a patient: a confirmation first, nothing saved before it', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'dragging is for computers');
  // The board sits under the department title: a tall window keeps every card away from the
  // bottom edge, where dragging scrolls the page.
  await page.setViewportSize({ width: 1280, height: 1200 });
  const server = await api(page);
  const last = family(testInfo);
  const chair = await server.chair();
  const patient = await server.patient(last, 'חדש');
  await loginViaApi(page, PHYSIO);
  await openBoard(page, server.departmentId, last, chair.assetCode);
  await expect(card(page, patient.displayName)).toContainText('ללא כיסא');

  await drag(page, chip(page, chair.assetCode), card(page, patient.displayName));
  const confirm = page.getByRole('dialog', { name: 'אישור שיוך' });
  await expect(confirm).toContainText(`לשייך את ${chair.assetCode}`);
  await confirm.getByRole('button', { name: 'ביטול' }).click();
  // Cancelled: nothing changed.
  await expect(card(page, patient.displayName)).toContainText('ללא כיסא');

  await drag(page, chip(page, chair.assetCode), card(page, patient.displayName));
  await page.getByRole('dialog', { name: 'אישור שיוך' }).getByRole('button', { name: 'שיוך', exact: true }).click();
  // Saving may take a few seconds while both browsers run the suite.
  await expect(toasts(page)).toContainText(`הכיסא ${chair.assetCode} שויך ל${patient.displayName}`, { timeout: 10_000 });
  await expect(card(page, patient.displayName).locator('[data-chair-chip]')).toHaveAttribute('data-chair-chip', chair.assetCode);
});

test('drag a chair from one patient to another: the first is left without a chair; onto "מחסנים" = return', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'dragging is for computers');
  // The board sits under the department title: a tall window keeps every card away from the
  // bottom edge, where dragging scrolls the page.
  await page.setViewportSize({ width: 1280, height: 1200 });
  const server = await api(page);
  const last = family(testInfo);
  const [chairA, chairC] = [await server.chair(), await server.chair()];
  const a = await server.patient(last, 'אלף');
  const b = await server.patient(last, 'בית');
  const c = await server.patient(last, 'גימל');
  await server.assign(chairA.id, a.id);
  await server.assign(chairC.id, c.id);
  await loginViaApi(page, PHYSIO);
  await openBoard(page, server.departmentId, last);

  // A → B (B has no chair): a plain move.
  await drag(page, chip(page, chairA.assetCode), card(page, b.displayName));
  const move = page.getByRole('dialog', { name: `העברת ${chairA.assetCode} למטופל/ת אחר/ת` });
  await expect(move).toContainText(`${a.displayName} יישאר/תישאר בלי כיסא.`);
  await move.getByRole('button', { name: 'העברה' }).click();
  await expect(toasts(page)).toContainText(`הכיסא ${chairA.assetCode} עבר מ${a.displayName} ל${b.displayName}`, { timeout: 10_000 });
  await expect(toasts(page)).toContainText(`יש להסיר את מדבקת השם של ${a.displayName} מהכיסא ${chairA.assetCode}.`, { timeout: 10_000 });
  await expect(card(page, a.displayName)).toContainText('ללא כיסא');
  await expect(card(page, b.displayName)).toContainText(chairA.assetCode);

  // B → C (C has a chair): a replacement for C, with the choice for C's old chair.
  await closeToasts(page);
  await drag(page, chip(page, chairA.assetCode), card(page, c.displayName));
  const replace = page.getByRole('dialog', { name: `העברת ${chairA.assetCode} למטופל/ת אחר/ת` });
  await expect(replace).toContainText(`כבר יש כיסא (${chairC.assetCode})`);
  await replace.getByRole('button', { name: 'העברה' }).click();
  await expect(replace.getByText('יש לבחור מחסן')).toBeVisible();
  await replace.getByRole('radio', { name: 'מחסן מבואה' }).check();
  await replace.getByRole('radio', { name: 'הכיסא תקין' }).check();
  await replace.getByRole('button', { name: 'העברה' }).click();
  await expect(toasts(page)).toContainText(`להעביר את מדבקת השם של ${c.displayName} מהכיסא ${chairC.assetCode} לכיסא ${chairA.assetCode}.`, { timeout: 10_000 });
  await expect(card(page, c.displayName)).toContainText(chairA.assetCode);

  // C's chair onto "מחסנים": the normal return dialog.
  await closeToasts(page);
  await drag(page, chip(page, chairA.assetCode), page.locator('[data-storage-drop]'));
  const back = page.getByRole('dialog', { name: `החזרת ${chairA.assetCode} למחסן` });
  await back.getByRole('radio', { name: 'מחסן קומת כניסה' }).check();
  await back.getByRole('radio', { name: 'הכיסא תקין' }).check();
  await back.getByRole('button', { name: 'החזרה', exact: true }).click();
  await expect(card(page, c.displayName)).toContainText('ללא כיסא');
});

test('the ⋮ menu moves a chair too (keyboard and phone alternative)', async ({ page }, testInfo) => {
  const server = await api(page);
  const last = family(testInfo);
  const chair = await server.chair();
  const a = await server.patient(last, 'ראשון');
  const b = await server.patient(last, 'שני');
  await server.assign(chair.id, a.id);
  await loginViaApi(page, PHYSIO);
  await openBoard(page, server.departmentId, last);
  await page.getByRole('button', { name: `פעולות עבור ${a.displayName}` }).click();
  await page.getByRole('button', { name: 'העברת הכיסא למטופל/ת אחר/ת' }).click();
  const dialog = page.getByRole('dialog', { name: `העברת ${chair.assetCode} למטופל/ת אחר/ת` });
  await dialog.getByLabel('חיפוש מטופל/ת').fill(b.displayName);
  await dialog.getByRole('radio', { name: new RegExp(b.displayName) }).click();
  await dialog.getByRole('button', { name: 'המשך' }).click();
  await dialog.getByRole('button', { name: 'העברה' }).click();
  await expect(card(page, b.displayName)).toContainText(chair.assetCode);
  await expect(card(page, a.displayName)).toContainText('ללא כיסא');
});

test('the old board address goes to "מחלקות ומיקומים"; the board is no longer in the menu', async ({ page }) => {
  await loginViaApi(page, PHYSIO);
  await page.goto('/assignments');
  await expect(page).toHaveURL(/\/locations$/);
  await expect(page.getByRole('heading', { level: 1, name: 'מחלקות ומיקומים' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'לוח שיוכים' })).toHaveCount(0);
});

test('management sees the board read-only: no dragging, no menus, no explanation', async ({ page }) => {
  const server = await api(page);
  await loginViaApi(page, BOARD);
  await page.goto(`/locations/department/${server.departmentId}`);
  // The first visit loads the board's code (drag library) – allow for a busy test machine.
  await expect(page.getByRole('heading', { level: 2, name: 'מטופלי המחלקה' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-patient-card]').first()).toBeVisible();
  await expect(page.locator('[aria-roledescription="כיסא לגרירה"]')).toHaveCount(0);
  await expect(page.locator('[data-storage-drop]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^פעולות עבור / })).toHaveCount(0);
  await expect(page.getByText(/הרשאת צפייה בלבד|מותרת רק ל|אין לך הרשאה לפעולה/)).toHaveCount(0);
});
