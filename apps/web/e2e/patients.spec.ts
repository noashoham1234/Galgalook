import { expect, test } from '@playwright/test';
import { BOARD, loginViaApi, PHYSIO } from './fixtures.ts';

test('physiotherapist adds a patient (no ID field); same name warns but may continue', async ({ page }, testInfo) => {
  const firstName = `דנה ${testInfo.project.name}`;
  await loginViaApi(page, PHYSIO);
  await page.goto('/patients');
  await expect(page.getByRole('heading', { level: 1, name: 'מטופלים' })).toBeVisible();

  const add = async (department: string) => {
    await page.getByRole('button', { name: 'הוספת מטופל/ת' }).click();
    const dialog = page.getByRole('dialog', { name: 'הוספת מטופל/ת' });
    await expect(dialog.getByLabel('מזהה פנימי')).toHaveCount(0);
    await expect(dialog.getByLabel('נמצא/ת במוסד')).toBeChecked();
    await dialog.getByRole('textbox', { name: 'שם משפחה', exact: true }).fill('כהן');
    await dialog.getByRole('textbox', { name: 'שם פרטי', exact: true }).fill(firstName);
    await dialog.getByLabel('מחלקה').selectOption({ label: department });
    await dialog.getByRole('button', { name: 'שמירה' }).click();
    return dialog;
  };

  await add('ספיר');
  await expect(page.getByText(`כהן ${firstName} נוסף/ה`)).toBeVisible();

  // Same name again → warning naming the department, then "להמשיך בכל זאת".
  const dialog = await add('אודם');
  await expect(dialog.getByRole('alert')).toContainText('קיים/ת כבר מטופל/ת בשם הזה במחלקה ספיר.');
  await dialog.getByRole('button', { name: 'להמשיך בכל זאת' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByLabel('חיפוש').fill(`כהן ${firstName}`);
  const rows = page.getByRole('listitem').filter({ hasText: `כהן ${firstName}` });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('ללא כיסא');
  // "פעיל/ה" is not shown next to patients who are in the institution.
  await expect(rows.first()).not.toContainText('פעיל');
});

test('moving a patient to another department moves their chair; the chair shows as model · size', async ({ page, isMobile }, testInfo) => {
  // One demo patient per browser project (tests run in parallel); both have a chair.
  const firstName = testInfo.project.name === 'desktop' ? 'מטופל/ת 19' : 'מטופל/ת 20';
  await loginViaApi(page, PHYSIO);
  await page.goto('/patients');
  await page.getByLabel('חיפוש').fill(firstName);
  const row = page.getByRole('listitem').filter({ hasText: `הדגמה ${firstName}` });
  const chairLink = row.getByRole('link', { name: /^כיסא / });
  await expect(chairLink).toHaveText(/^.+ · \d+X\d+$/);
  const chairCode = /\((WC-\d{6})\)/.exec((await chairLink.getAttribute('aria-label'))!)![1]!;

  await row.getByRole('button', { name: /עריכת/ }).click();
  const dialog = page.getByRole('dialog', { name: /עריכת/ });
  await dialog.getByLabel('מחלקה').selectOption({ label: 'ענבר' });
  await expect(dialog.getByText(`הכיסא ${chairCode} יעבור יחד איתו/ה`)).toBeVisible();
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByText(new RegExp(`הועבר/ה למחלקת ענבר. הכיסא ${chairCode} עבר יחד איתו/ה`))).toBeVisible();

  // The name label on the chair is now out of date: on a computer the app offers a new one
  // (printing is a computer-only screen, so a phone shows no offer).
  const offer = page.getByRole('dialog', { name: 'להדפיס מדבקת שם חדשה?' });
  if (isMobile) {
    await expect(offer).toHaveCount(0);
  } else {
    await expect(offer).toContainText('עבר/ה למחלקת ענבר');
    await offer.getByRole('link', { name: 'הדפסת מדבקת שם חדשה' }).click();
    await expect(page).toHaveURL(/\/labels\?patients=/);
    await expect(page.getByTestId('label-page-preview').getByText('מחלקת ענבר')).toBeVisible();
    await page.goBack();
  }

  await chairLink.click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/– (ענבר|בתיקון)/);
  // In the location section (and again under the current assignment).
  await expect(page.getByText('מחלקת ענבר', { exact: true }).first()).toBeVisible();
  // The movement history is on the computer chair page only.
  if (!isMobile) await expect(page.getByText('העברת מטופל/ת בין מחלקות').first()).toBeVisible();
});

test('the chair list finds a chair by the patient name', async ({ page }) => {
  await loginViaApi(page, PHYSIO);
  await page.goto('/wheelchairs');
  await page.getByLabel('חיפוש', { exact: true }).fill('מטופל/ת 01');
  await expect(page.getByRole('link', { name: /WC-\d{6} – הדגמה מטופל\/ת 01/ }).filter({ visible: true })).toHaveCount(1);
});

test('places as cards: floor, patients, chairs per model; adding a storage room with a floor', async ({ page }, testInfo) => {
  const name = `מחסן בדיקה ${testInfo.project.name}`;
  await loginViaApi(page, PHYSIO);
  await page.goto('/locations');
  const departments = page.getByRole('region', { name: 'מחלקות' });
  await expect(departments.getByRole('heading', { level: 3 })).toHaveCount(10);
  const odem = departments.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'אודם', exact: true }) });
  // No floor entered → nothing about the floor; a colored strip (gemstone color) with readable text.
  await expect(odem).not.toContainText('קומה');
  await expect(odem).toHaveAttribute('data-place-color', '#c62828');
  const yahalom = departments.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'יהלום', exact: true }) });
  await expect(yahalom.getByRole('heading', { name: 'יהלום' })).toHaveCSS('color', 'rgb(11, 26, 46)');
  await expect(odem).toContainText(/\d+ מטופלים/);
  await expect(odem).not.toContainText('פעילים');
  // A model row opens the chair list filtered to this department and model.
  const modelRow = odem.getByRole('list', { name: 'לפי דגם' }).getByRole('link').first();
  const modelName = (await modelRow.locator('span').first().textContent())!.trim();
  await modelRow.click();
  await expect(page.getByRole('button', { name: `הסרת סינון: דגם: ${modelName}` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'הסרת סינון: מיקום: אודם' })).toBeVisible();

  await page.goto('/locations');
  await page.getByRole('button', { name: 'הוספת מחסן' }).click();
  const dialog = page.getByRole('dialog', { name: 'הוספת מחסן' });
  await dialog.getByLabel('שם המחסן').fill(name);
  await dialog.getByLabel('קומה').fill('מינוס 1');
  // A new storage room gets the first free neutral color; another one can be chosen.
  await expect(dialog.getByRole('radio', { name: 'טאופ' })).toBeChecked();
  await dialog.getByText('חאקי בהיר').click();
  await dialog.getByRole('button', { name: 'שמירה' }).click();
  const card = page.getByRole('region', { name: 'מחסנים' }).getByRole('listitem').filter({ hasText: name });
  await expect(card).toContainText('קומה מינוס 1');
  await expect(card).toHaveAttribute('data-place-color', '#c2b8a3');
});

test('management: patients and places are view-only (actions not shown at all)', async ({ page }) => {
  await loginViaApi(page, BOARD);
  await page.goto('/patients');
  await expect(page.getByRole('heading', { level: 1, name: 'מטופלים' })).toBeVisible();
  await expect(page.getByRole('button', { name: /הוספת מטופל\/ת/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /עריכת|שיוך כיסא/ })).toHaveCount(0);
  // No greyed-out buttons and no "no permission" hints anywhere (decided 2026-11-29).
  await expect(page.getByText(/הרשאת צפייה בלבד|מותרת רק ל|אין לך הרשאה לפעולה/)).toHaveCount(0);
  await page.goto('/locations');
  await expect(page.getByRole('heading', { level: 1, name: 'מחלקות ומיקומים' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'הוספת מחלקה' })).toHaveCount(0);
  // No greyed-out buttons and no "no permission" hints anywhere (decided 2026-11-29).
  await expect(page.getByText(/הרשאת צפייה בלבד|מותרת רק ל|אין לך הרשאה לפעולה/)).toHaveCount(0);
});

test('phone: no dashboard – the first screen is the chair list, also when its address is opened', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone layout');
  await loginViaApi(page, BOARD);
  await page.goto('/');
  await expect(page).toHaveURL(/\/wheelchairs$/);
  await expect(page.getByRole('heading', { level: 1, name: 'כיסאות גלגלים' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'ניווט מהיר' }).getByRole('link', { name: 'לוח בקרה' })).toHaveCount(0);
  await page.getByRole('button', { name: 'עוד' }).click();
  await expect(page.getByRole('link', { name: 'לוח בקרה' })).toHaveCount(0);
});

test('dashboard (computer): per-model chart with legend and table view; "כיסאות של מטופלים שעזבו" card', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the dashboard is for computers');
  await loginViaApi(page, BOARD);
  await page.goto('/');
  const chart = page.getByRole('region', { name: 'כיסאות לפי מחלקה' });
  await expect(chart.getByRole('list', { name: 'מקרא דגמים' }).getByRole('listitem').first()).toBeVisible();
  // Department names on the axis: bold and larger; straight when every column has room
  // for its name (a wide screen), tilted otherwise.
  const tick = chart.locator('svg text').filter({ hasText: /^אודם$/ }).first();
  await expect(tick).toHaveAttribute('font-weight', '700');
  // 1280 px: the chart has two thirds of the width – not enough, tilted.
  await expect(tick).toHaveAttribute('transform', /rotate\(-35/);
  await page.setViewportSize({ width: 1800, height: 1000 });
  await expect(tick).not.toHaveAttribute('transform', /rotate/);
  await page.setViewportSize({ width: 1280, height: 720 });
  // The table replaces the chart (and back); the choice is remembered.
  await chart.getByRole('button', { name: 'הצגה כטבלה' }).click();
  await expect(chart.getByRole('table')).toBeVisible();
  await expect(chart.getByRole('list', { name: 'מקרא דגמים' })).toHaveCount(0);
  await expect(chart.getByRole('rowheader', { name: 'אודם' }).locator('[data-color="#c62828"]')).toBeVisible();
  await expect(chart.getByRole('columnheader').locator('[data-model-color]').first()).toBeVisible();
  await page.reload();
  await expect(chart.getByRole('table')).toBeVisible();
  await chart.getByRole('button', { name: 'הצגה כגרף' }).click();
  await expect(chart.getByRole('list', { name: 'מקרא דגמים' })).toBeVisible();
  // The table stays only for screen readers in chart view.
  await expect(chart.locator('table').locator('..')).toHaveClass(/sr-only/);

  const card = page.getByRole('link', { name: /כיסאות של מטופלים שעזבו/ });
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.getByRole('button', { name: 'הסרת סינון: כיסאות של מטופלים שעזבו' })).toBeVisible();

  // Nothing scrolls sideways with the larger text.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
