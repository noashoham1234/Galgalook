import { expect, test } from '@playwright/test';
import { loginViaApi, openDepartment, patientMenu, PHYSIO } from './fixtures.ts';

/** "One door" for chair assignment (2026-12-09). */

test('A: "מתאים ל…" is set when adding a patient, shown on the patient page, and can be cleared', async ({ page }, testInfo) => {
  const name = `התאמה ${testInfo.project.name === 'phone' ? 'טלפון' : 'מחשב'} ${Date.now() % 100000}`;
  await loginViaApi(page, PHYSIO);
  await openDepartment(page, 'טופז');
  await page.locator('[data-banner-action]').first().click();
  const dialog = page.getByRole('dialog', { name: 'הוספת מטופל/ת' });
  await dialog.getByLabel('שם משפחה', { exact: true }).fill('בדיקה');
  await dialog.getByLabel('שם פרטי', { exact: true }).fill(name);
  const fit = dialog.locator('[data-patient-fit]');
  await fit.getByLabel('דגם').selectOption({ label: 'ריקליינר' });
  await fit.getByLabel('מידה').selectOption({ label: '45X40' });
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('link', { name: `בדיקה ${name}` }).first().click();
  await expect(page.locator('[data-patient-fit-line]')).toHaveText('ריקליינר 45X40');

  await patientMenu(page, 'עריכה');
  const edit = page.getByRole('dialog');
  await expect(edit.locator('[data-patient-fit]').getByLabel('דגם')).toHaveValue(/.+/);
  await edit.locator('[data-patient-fit]').getByLabel('דגם').selectOption({ label: 'לא נקבע' });
  await edit.getByRole('button', { name: 'שמירה' }).click();
  await expect(edit).toBeHidden();
  await expect(page.locator('[data-patient-fit-line]')).toHaveText('45X40');
});
