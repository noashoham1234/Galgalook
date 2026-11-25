import { expect, test } from '@playwright/test';
import { BOARD, loginViaApi, PHYSIO } from './fixtures.ts';

test('physiotherapist adds a patient; the name is shown "שם משפחה שם פרטי"', async ({ page }, testInfo) => {
  const internalId = `P-E2E-${testInfo.project.name}`;
  await loginViaApi(page, PHYSIO);
  await page.goto('/patients');
  await expect(page.getByRole('heading', { level: 1, name: 'מטופלים' })).toBeVisible();

  await page.getByRole('button', { name: 'הוספת מטופל/ת' }).click();
  const dialog = page.getByRole('dialog', { name: 'הוספת מטופל/ת' });
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(dialog.getByText('יש להזין שם משפחה')).toBeVisible();
  await dialog.getByLabel('שם משפחה').fill('כהן');
  await dialog.getByLabel('שם פרטי').fill(`דנה ${testInfo.project.name}`);
  await dialog.getByLabel('מזהה פנימי').fill(internalId);
  await dialog.getByLabel('מחלקה').selectOption({ label: 'ספיר' });
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByText(`כהן דנה ${testInfo.project.name} נוסף/ה`)).toBeVisible();

  await page.getByLabel('חיפוש').fill(internalId);
  const row = page.getByRole('listitem').filter({ hasText: internalId });
  await expect(row).toContainText(`כהן דנה ${testInfo.project.name}`);
  await expect(row).toContainText('מחלקת ספיר');
  await expect(row).toContainText('ללא כיסא');
});

test('moving a patient to another department moves their chair with them', async ({ page }, testInfo) => {
  // One demo patient per browser project (tests run in parallel); both have a chair.
  const internalId = testInfo.project.name === 'desktop' ? 'P-DEMO-019' : 'P-DEMO-020';
  await loginViaApi(page, PHYSIO);
  await page.goto('/patients');
  await page.getByLabel('חיפוש').fill(internalId);
  const row = page.getByRole('listitem').filter({ hasText: internalId });
  const chairCode = (await row.getByRole('link', { name: /כיסא WC-/ }).textContent())!.replace('כיסא', '').trim();

  await row.getByRole('button', { name: /עריכת/ }).click();
  const dialog = page.getByRole('dialog', { name: /עריכת/ });
  await dialog.getByLabel('מחלקה').selectOption({ label: 'ענבר' });
  await expect(dialog.getByText(`הכיסא ${chairCode} יעבור יחד איתו/ה`)).toBeVisible();
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByText(new RegExp(`הועבר/ה למחלקת ענבר. הכיסא ${chairCode} עבר יחד איתו/ה`))).toBeVisible();

  // The chair page: now in ענבר, and the move is in its history.
  await row.getByRole('link', { name: /כיסא WC-/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/– (ענבר|בתיקון)/);
  await expect(page.getByText('מחלקת ענבר', { exact: true })).toBeVisible();
  await expect(page.getByText('העברת מטופל/ת בין מחלקות').first()).toBeVisible();
});

test('the chair list finds a chair by the patient name', async ({ page }) => {
  await loginViaApi(page, PHYSIO);
  await page.goto('/wheelchairs');
  await page.getByLabel('חיפוש', { exact: true }).fill('P-DEMO-001');
  const results = page.getByRole('link', { name: /WC-\d{6} – הדגמה מטופל\/ת 01/ }).filter({ visible: true });
  await expect(results).toHaveCount(1);
});

test('places: 10 departments and the storage rooms; a physiotherapist adds a storage room', async ({ page }, testInfo) => {
  const name = `מחסן בדיקה ${testInfo.project.name}`;
  await loginViaApi(page, PHYSIO);
  await page.goto('/locations');
  const departments = page.getByRole('region', { name: 'מחלקות' });
  await expect(departments.getByRole('listitem')).toHaveCount(10);
  await page.getByRole('button', { name: 'הוספת מחסן' }).click();
  const dialog = page.getByRole('dialog', { name: 'הוספת מחסן' });
  await dialog.getByLabel('שם המחסן').fill(name);
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByRole('region', { name: 'מחסנים' }).getByText(name)).toBeVisible();
});

test('management: patients and places are view-only (greyed out with the reason)', async ({ page }) => {
  await loginViaApi(page, BOARD);
  await page.goto('/patients');
  await expect(page.getByRole('button', { name: /הוספת מטופל\/ת/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /עריכת/ })).toHaveCount(0);
  await page.goto('/locations');
  await expect(page.getByRole('button', { name: 'הוספת מחלקה' })).toHaveCount(0);
  await expect(page.getByText('להנהלה הרשאת צפייה בלבד.')).toBeVisible();
});
