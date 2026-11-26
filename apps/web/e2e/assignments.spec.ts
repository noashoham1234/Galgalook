import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { E2E_QR_CHAIR } from './env.ts';
import { BOARD, loginViaApi, PHYSIO } from './fixtures.ts';

/**
 * Phase 4a: assign, return, replace. Every test makes its OWN chairs and
 * patient through the API (desktop and phone run in parallel on one test DB).
 */

type Api = Awaited<ReturnType<typeof api>>;

/** Logs in through the API and returns helpers that call it as that user. */
async function api(page: Page, user = PHYSIO) {
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: user.fullName, password: user.password },
  });
  expect(login.status()).toBe(200);
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const call = async <T>(method: 'get' | 'post', path: string, data?: object): Promise<T> => {
    const res = await page.request[method](`/api/v1${path}`, { headers, data });
    expect(res.status(), await res.text()).toBeLessThan(400);
    return (await res.json()) as T;
  };
  const catalogs = await call<{ models: Array<{ id: string; name: string }>; seatSizes: Array<{ id: string }>; departments: Array<{ id: string; name: string }>; locations: Array<{ id: string; name: string }> }>('get', '/catalogs');
  return {
    call,
    async newChair(): Promise<{ id: string; assetCode: string }> {
      return call('post', '/wheelchairs', {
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
      });
    },
    async newPatient(firstName: string): Promise<{ id: string; displayName: string }> {
      return call('post', '/patients', {
        firstName,
        lastName: 'שיוכים',
        departmentId: catalogs.departments.find((d) => d.name === 'ברקת')!.id,
        active: true,
        allowDuplicateName: true,
      });
    },
  };
}

const unique = (testInfo: TestInfo, word: string) => `${word} ${testInfo.project.name === 'phone' ? 'טלפון' : 'מחשב'} ${Date.now() % 100000}`;

/** Picks a chair in the open picker by searching its code. */
async function pickChair(page: Page, assetCode: string) {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('חיפוש כיסא').fill(assetCode);
  await dialog.getByRole('radio', { name: new RegExp(`^${assetCode} ·`) }).click();
  await dialog.getByRole('button', { name: 'המשך' }).click();
}

test('patient page: assign a chair with a note, then return it for repair with the name-label reminder', async ({ page, isMobile }, testInfo) => {
  const server: Api = await api(page);
  const chair = await server.newChair();
  const patient = await server.newPatient(unique(testInfo, 'שיוך'));
  await loginViaApi(page, PHYSIO);

  // From the patients list: the name opens the patient page.
  await page.goto('/patients');
  await page.getByLabel('חיפוש').fill(patient.displayName);
  await page.getByRole('link', { name: patient.displayName, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(patient.displayName);
  await expect(page.getByText('אין למטופל/ת כיסא כרגע.')).toBeVisible();

  await page.getByRole('button', { name: 'שיוך כיסא' }).click();
  const dialog = page.getByRole('dialog', { name: `שיוך כיסא ל${patient.displayName}` });
  // "המשך" waits for a choice: nothing is saved before the confirmation.
  await expect(dialog.getByRole('button', { name: 'המשך' })).toBeDisabled();
  await pickChair(page, chair.assetCode);
  await expect(dialog).toContainText(`לשייך את ${chair.assetCode}`);
  await dialog.getByLabel('הערה').fill('הכרית נשארה במחלקה');
  await dialog.getByRole('button', { name: 'שיוך', exact: true }).click();
  await expect(page.getByText(`הכיסא ${chair.assetCode} שויך ל${patient.displayName}`)).toBeVisible();

  // A new name label is offered on a computer only.
  const done = page.getByRole('dialog', { name: 'הכיסא שויך' });
  if (isMobile) await expect(done).toHaveCount(0);
  else {
    await expect(done.getByRole('link', { name: 'הדפסת מדבקת שם חדשה' })).toHaveAttribute('href', `/labels?patients=${patient.id}`);
    await done.getByRole('button', { name: 'לא עכשיו' }).click();
  }
  await expect(page.getByRole('link', { name: new RegExp(`\\(${chair.assetCode}\\)`) })).toBeVisible();
  await expect(page.getByText('הערה: הכרית נשארה במחלקה')).toBeVisible();

  // Return: storage room + "צריך תיקון" + what to fix.
  await page.getByRole('button', { name: 'החזרה למחסן' }).click();
  const back = page.getByRole('dialog', { name: `החזרת ${chair.assetCode} למחסן` });
  await back.getByRole('button', { name: 'החזרה', exact: true }).click();
  await expect(back.getByText('יש לבחור מחסן')).toBeVisible();
  await back.getByRole('radio', { name: 'מחסן מבואה' }).check();
  await back.getByRole('radio', { name: 'צריך תיקון' }).check();
  await back.getByLabel('מה צריך לתקן?').fill('הבלם השמאלי רופף');
  await back.getByRole('button', { name: 'החזרה', exact: true }).click();

  const reminder = page.getByRole('dialog', { name: 'הכיסא הוחזר למחסן' });
  await expect(reminder).toContainText(`יש להסיר את מדבקת השם של ${patient.displayName} מהכיסא ${chair.assetCode}.`);
  await reminder.getByRole('button', { name: 'הבנתי' }).click();
  await expect(page.getByText('אין למטופל/ת כיסא כרגע.')).toBeVisible();
  await expect(page.getByText('הוחזר – צריך תיקון', { exact: false })).toBeVisible();
  await expect(page.getByText('לתיקון: הבלם השמאלי רופף')).toBeVisible();

  // The chair is in repair in that storage room, and cannot be assigned until it is fixed.
  await page.getByRole('link', { name: new RegExp(`^${chair.assetCode} ·`) }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${chair.assetCode} – בתיקון – מחסן מבואה`);
  await expect(page.getByRole('button', { name: /שיוך למטופל\/ת/ })).toBeDisabled();
});

test('chair page: assign to a patient, then replace the chair (old one back to storage)', async ({ page, isMobile }, testInfo) => {
  const server = await api(page);
  const [first, second] = [await server.newChair(), await server.newChair()];
  const patient = await server.newPatient(unique(testInfo, 'החלפה'));
  await loginViaApi(page, PHYSIO);

  await page.goto(`/wheelchairs/${first.id}`);
  await page.getByRole('button', { name: 'שיוך למטופל/ת' }).click();
  const dialog = page.getByRole('dialog', { name: `שיוך ${first.assetCode} למטופל/ת` });
  await dialog.getByLabel('חיפוש מטופל/ת').fill(patient.displayName);
  await dialog.getByRole('radio', { name: new RegExp(patient.displayName) }).click();
  await dialog.getByRole('button', { name: 'המשך' }).click();
  await dialog.getByRole('button', { name: 'שיוך', exact: true }).click();
  if (!isMobile) await page.getByRole('dialog', { name: 'הכיסא שויך' }).getByRole('button', { name: 'לא עכשיו' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${first.assetCode} – ${patient.displayName} – ברקת`);

  await page.getByRole('button', { name: 'החלפת כיסא' }).click();
  const replace = page.getByRole('dialog', { name: `החלפת כיסא ל${patient.displayName}` });
  await pickChair(page, second.assetCode);
  await replace.getByRole('radio', { name: 'מחסן קומת כניסה' }).check();
  await replace.getByRole('radio', { name: 'הכיסא תקין' }).check();
  await replace.getByRole('button', { name: 'החלפה' }).click();

  const done = page.getByRole('dialog', { name: 'הכיסא הוחלף' });
  await expect(done).toContainText(`יש להסיר את מדבקת השם של ${patient.displayName} מהכיסא ${first.assetCode}.`);
  if (isMobile) await expect(done.getByRole('link', { name: 'הדפסת מדבקת שם חדשה' })).toHaveCount(0);
  else await expect(done.getByRole('link', { name: 'הדפסת מדבקת שם חדשה' })).toBeVisible();
  await done.getByRole('button', { name: isMobile ? 'הבנתי' : 'לא עכשיו' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${first.assetCode} – פנוי – מחסן קומת כניסה`);
  await page.goto(`/wheelchairs/${second.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${second.assetCode} – ${patient.displayName} – ברקת`);
});

test('management sees the assignment buttons greyed out with the reason', async ({ page }) => {
  const server = await api(page);
  const chair = await server.newChair();
  await loginViaApi(page, BOARD);
  await page.goto(`/wheelchairs/${chair.id}`);
  await expect(page.getByRole('button', { name: /שיוך למטופל\/ת/ })).toBeDisabled();
  await expect(page.getByText('להנהלה הרשאת צפייה בלבד.').first()).toBeVisible();
});

test('phone: "סריקת כיסא" in the chair picker chooses the scanned chair', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'camera scanning is for phones');
  const server = await api(page);
  const patient = await server.newPatient(unique(testInfo, 'סריקה'));
  await loginViaApi(page, PHYSIO);
  await page.goto(`/patients/${patient.id}`);
  await page.getByRole('button', { name: 'שיוך כיסא' }).click();
  await page.getByRole('button', { name: 'סריקת כיסא' }).click();
  // The fake camera shows the label of WC-000003 (available in the demo data). Not saved: cancelled below.
  const outer = page.getByRole('dialog', { name: `שיוך כיסא ל${patient.displayName}` });
  await expect(outer.getByRole('radio', { name: new RegExp(`^${E2E_QR_CHAIR} ·`) })).toHaveAttribute('aria-checked', 'true', { timeout: 20_000 });
  await expect(outer.getByRole('button', { name: 'המשך' })).toBeEnabled();
  await outer.getByRole('button', { name: 'ביטול' }).click();
});
