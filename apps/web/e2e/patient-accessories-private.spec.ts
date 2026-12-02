import { expect, test, type Page } from '@playwright/test';
import { loginViaApi, openDepartment, PHYSIO } from './fixtures.ts';

/** 4R-e: accessories belong to the patient; a chair may be private (only with its owner). */

const unique = (base: string, project: string) => `${base} ${project === 'phone' ? 'טלפון' : 'מחשב'} ${Date.now() % 100000}`;

async function apiPatient(page: Page, firstName: string): Promise<{ id: string; displayName: string }> {
  const login = await page.request.post('/api/v1/auth/login', { headers: { 'x-galgalook-client': 'web' }, data: { fullName: PHYSIO.fullName, password: PHYSIO.password } });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const catalogs = await (await page.request.get('/api/v1/catalogs', { headers })).json();
  const res = await page.request.post('/api/v1/patients', {
    headers,
    data: { firstName, lastName: 'פרטי', departmentId: catalogs.departments.find((d: { name: string }) => d.name === 'שוהם').id },
  });
  expect(res.status()).toBe(201);
  return res.json();
}

test('the patient dialog chooses the patient\'s accessories; the patient page shows them; the chair form has none', async ({ page }, testInfo) => {
  const firstName = unique('ציוד', testInfo.project.name);
  await loginViaApi(page, PHYSIO);
  await openDepartment(page, 'שוהם');
  await page.getByRole('button', { name: 'הוספת מטופל/ת' }).click();
  const dialog = page.getByRole('dialog', { name: 'הוספת מטופל/ת' });
  await dialog.getByRole('textbox', { name: 'שם משפחה', exact: true }).fill('ציודי');
  await dialog.getByRole('textbox', { name: 'שם פרטי', exact: true }).fill(firstName);
  await dialog.locator('[data-accessories]').getByLabel('כרית ויסקואלסטית').check();
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(dialog).toHaveCount(0);
  await page.locator(`[data-patient-card="ציודי ${firstName}"]`).getByRole('link', { name: `ציודי ${firstName}` }).click();
  await expect(page.locator('[data-patient-accessories]')).toContainText('כרית ויסקואלסטית');

  await page.goto('/wheelchairs/new');
  await expect(page.locator('main legend', { hasText: 'ציוד נלווה' })).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('checkbox', { name: 'כרית ויסקואלסטית' })).toHaveCount(0);
});

test('a private chair is added with its owner, shows "פרטי", and has no return or replacement', async ({ page }, testInfo) => {
  const owner = await apiPatient(page, unique('בעלים', testInfo.project.name));
  await loginViaApi(page, PHYSIO);
  await page.goto('/wheelchairs/new');
  await page.getByLabel('דגם').selectOption({ index: 1 });
  await page.getByLabel('מידה (רוחב X עומק)').selectOption({ index: 1 });
  await page.getByRole('radio', { name: 'פרטי' }).check();
  // An owner instead of a storage room.
  await expect(page.getByLabel('מחסן')).toHaveCount(0);
  await page.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByText('יש לבחור את המטופל/ת שהכיסא שלו/ה')).toBeVisible();
  await page.getByLabel('חיפוש מטופל/ת').fill(owner.displayName);
  await page.getByRole('radio', { name: new RegExp(owner.displayName) }).click();
  await page.getByRole('button', { name: 'שמירה' }).click();
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toContainText(owner.displayName);
  await expect(heading.locator('[data-private]')).toHaveText('פרטי');
  await expect(page.getByRole('button', { name: /החזרה למחסן|החלפת כיסא/ })).toHaveCount(0);
});
