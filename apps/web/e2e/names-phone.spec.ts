import { expect, test } from '@playwright/test';
import { loginViaApi, openDepartment, openPatient, PHYSIO } from './fixtures.ts';

/**
 * Patient names on a phone (fix after the 4R-c review, 2026-12-02): typing the Hebrew name
 * letter by letter fills the RIGHT English field with the WHOLE transliteration, and every
 * change follows – while the English was not typed by hand. Add and edit dialogs.
 */
test('phone: the English name follows the Hebrew letter by letter, in the right field (add and edit)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'typing on a phone');
  await loginViaApi(page, PHYSIO);
  await openDepartment(page, 'תרשיש');
  await page.getByRole('button', { name: 'הוספת מטופל/ת' }).click();
  const dialog = page.getByRole('dialog', { name: 'הוספת מטופל/ת' });
  const lastHe = dialog.getByRole('textbox', { name: 'שם משפחה', exact: true });
  const firstHe = dialog.getByRole('textbox', { name: 'שם פרטי', exact: true });
  const lastEn = dialog.getByLabel('שם משפחה באנגלית');
  const firstEn = dialog.getByLabel('שם פרטי באנגלית');

  await lastHe.pressSequentially('שמש', { delay: 60 });
  await expect(lastEn).toHaveValue('Shemesh');
  await expect(firstEn).toHaveValue('');
  await firstHe.pressSequentially('נעה', { delay: 60 });
  await expect(firstEn).toHaveValue('Noa');
  await expect(lastEn).toHaveValue('Shemesh');
  // A correction of the Hebrew updates the English (it was not typed by hand).
  await lastHe.press('End');
  await lastHe.pressSequentially('ון', { delay: 60 });
  await expect(lastEn).toHaveValue('Shmeshon');
  await lastHe.press('Backspace');
  await lastHe.press('Backspace');
  await expect(lastEn).toHaveValue('Shemesh');
  // Typed by hand: never overwritten.
  await firstEn.fill('Noah');
  await firstHe.press('End');
  await firstHe.press('Backspace');
  await expect(firstEn).toHaveValue('Noah');
  await firstHe.pressSequentially('ה');
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  const sameName = dialog.getByRole('button', { name: 'להמשיך בכל זאת' });
  if (await sameName.isVisible().catch(() => false)) await sameName.click();
  await expect(dialog).toHaveCount(0);

  // Edit: the automatic English last name still follows the Hebrew.
  await openPatient(page, 'שמש נעה');
  await page.getByRole('button', { name: 'עריכה', exact: true }).click();
  const edit = page.getByRole('dialog', { name: /עריכת/ });
  const editLast = edit.getByRole('textbox', { name: 'שם משפחה', exact: true });
  await editLast.press('End');
  await editLast.pressSequentially('ון', { delay: 60 });
  await expect(edit.getByLabel('שם משפחה באנגלית')).toHaveValue('Shmeshon');
  // The hand-typed English first name stays.
  await expect(edit.getByLabel('שם פרטי באנגלית')).toHaveValue('Noah');
  await edit.getByRole('button', { name: 'ביטול' }).click();
});
