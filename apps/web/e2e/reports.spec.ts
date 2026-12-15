import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { BOARD, loginViaApi, phoneMenuButton, PHYSIO, choose } from './fixtures.ts';

/**
 * Phase 6a – "דוחות": computers only, all three roles. The numbers themselves are checked in
 * `reports.db.test.ts`; here: the screen, the choices in the address, the header.
 */

test('a physiotherapist opens "דוחות" from the menu: purchases of a past quarter list a chair bought then; the header names the period and the department', async ({ page, isMobile }) => {
  test.skip(isMobile, 'computers only');
  // A chair bought in a quarter no other test uses.
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: PHYSIO.fullName, password: PHYSIO.password },
  });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const catalogs = await (await page.request.get('/api/v1/catalogs', { headers })).json();
  const created = await page.request.post('/api/v1/wheelchairs', {
    headers,
    data: {
      modelId: catalogs.models[0].id,
      seatSizeId: catalogs.seatSizes[0].id,
      condition: 'ready',
      storageLocationId: catalogs.locations.find((l: { type: string }) => l.type === 'storage').id,
      manufacturer: '',
      serialNumber: '',
      acquisitionDate: '2021-05-10',
      footrestType: '',
      armrestType: '',
      accessoryIds: [],
      notes: '',
    },
  });
  expect(created.status(), await created.text()).toBeLessThan(400);
  const chair = await created.json();

  await loginViaApi(page, PHYSIO);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'ניווט ראשי' }).getByRole('link', { name: 'דוחות' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'דוחות' })).toBeVisible();
  // The default: "כל כיסאות המוסד", the current quarter.
  await expect(page.getByRole('heading', { level: 2, name: 'כל כיסאות המוסד בסוף התקופה' })).toBeVisible();

  await choose(page, 'דוח', 'רכישות', { exact: true });
  // The line under the list explains the chosen report.
  await expect(page.getByText('כיסאות שתאריך הרכישה שלהם בתקופה, לפי דגם ומידה')).toBeVisible();
  await page.getByLabel('שנה', { exact: true }).selectOption('2021');
  await choose(page, 'תקופה', 'רבעון 2 (אפריל–יוני)', { exact: true });
  await expect(page).toHaveURL(/kind=purchases/);
  await expect(page).toHaveURL(/year=2021/);
  await expect(page.locator('main [data-report-period]')).toContainText('רבעון 2 (אפריל–יוני) 2021');
  await expect(page.locator('main [data-report-period]')).toContainText('01/04/2021 – 30/06/2021');
  await expect(page.locator('main [data-report-department]')).toHaveText('כל המחלקות');
  await expect(page.locator('main [data-report-produced]')).toContainText(PHYSIO.fullName);
  await expect(page.locator('main [data-report-table="רשימת הכיסאות"]')).toContainText(chair.assetCode);
  await expect(page.locator('main [data-report-table="לפי דגם ומידה"] [data-report-totals]')).toBeVisible();

  // A department: the chair is in a storage room, so it is not in that department's purchases.
  await choose(page, 'מחלקה', 'ספיר', { exact: true });
  await expect(page.locator('main [data-report-department]')).toHaveText('מחלקת ספיר');
  await expect(page.locator('main [data-report-table="רשימת הכיסאות"]')).not.toContainText(chair.assetCode);

  // The address keeps the choice (reload = the same report).
  await page.reload();
  await expect(page.locator('main [data-report-department]')).toHaveText('מחלקת ספיר');
  await expect(page.getByLabel('דוח', { exact: true })).toHaveValue('purchases');
});

test('management sees reports too; every report kind opens', async ({ page, isMobile }) => {
  test.skip(isMobile, 'computers only');
  await loginViaApi(page, BOARD);
  await page.goto('/reports?kind=inventory&year=2026&period=year');
  for (const heading of ['רכישות', 'כיסאות שהוצאו משימוש', 'כיסאות פרטיים', 'בקשות לכיסאות', 'כל כיסאות המוסד בסוף התקופה']) {
    await choose(page, 'דוח', heading, { exact: true });
    await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
    await expect(page.locator('main [data-report-table]').first()).toBeVisible();
  }
  if (process.env.SCREENSHOTS_DIR) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: `${process.env.SCREENSHOTS_DIR}/reports-inventory.png`, fullPage: true });
  }
});

test('phones: no "דוחות" in the menu, and the address goes to "מחלקות"', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones');
  await loginViaApi(page, PHYSIO);
  await page.goto('/locations');
  await phoneMenuButton(page).click();
  await expect(page.getByRole('dialog', { name: 'תפריט' }).getByRole('link', { name: 'דוחות' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto('/reports');
  await expect(page).toHaveURL(/\/locations$/);
});

test('6b: "הורדה לאקסל" downloads the report; "הדפסה" prints only the report on A4 with its header', async ({ page, isMobile }) => {
  test.skip(isMobile, 'computers only');
  await loginViaApi(page, BOARD);
  await page.goto('/reports?kind=inventory&year=2026&period=year');
  await expect(page.locator('main [data-report-table="לפי דגם ומידה"]').first()).toBeVisible();

  // Excel: the file name names the report and the period; the sheet is right-to-left and has the tables.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'הורדה לאקסל' }).click()]);
  expect(download.suggestedFilename()).toBe('כל כיסאות המוסד בסוף התקופה – שנה שלמה 2026.xlsx');
  const zip = unzipSync(new Uint8Array(readFileSync((await download.path())!)));
  const xml = strFromU8(zip['xl/worksheets/sheet1.xml']!) + strFromU8(zip['xl/sharedStrings.xml'] ?? new Uint8Array());
  expect(xml).toContain('rightToLeft="1"');
  for (const text of ['כל כיסאות המוסד בסוף התקופה', 'כל המחלקות', 'לפי מקום', 'רשימת הכיסאות', 'סה״כ']) expect(xml, text).toContain(text);
  await expect(page.getByTestId('toasts')).toContainText('קובץ האקסל ירד.');

  // Print: the window opens (stubbed), and in print only the report is visible.
  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed++;
    };
  });
  const recorded = page.waitForResponse((r) => r.url().endsWith('/api/v1/reports/printed') && r.status() === 204);
  await page.getByRole('button', { name: 'הדפסה', exact: true }).click();
  await recorded;
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('[data-report-print]')).toBeVisible();
  await expect(page.locator('[data-report-print] [data-report-department]')).toHaveText('כל המחלקות');
  await expect(page.getByRole('navigation', { name: 'ניווט ראשי' })).toBeHidden();
  await expect(page.locator('main')).toBeHidden();
  // A real PDF from Chrome's print: every page A4 (595 × 842 points), more than one page (the list
  // continues), and printing twice gives the same – a narrow print page is not "a phone" (it once sent
  // this computer-only screen away in the middle of printing).
  const mediaBoxes = async () => {
    const pdfBytes = await page.pdf({ preferCSSPageSize: true });
    if (process.env.SCREENSHOTS_DIR) writeFileSync(`${process.env.SCREENSHOTS_DIR}/report.pdf`, pdfBytes);
    return [...pdfBytes.toString('latin1').matchAll(/\/MediaBox \[([^\]]*)\]/g)].map((m) => m[1]!.split(' ').slice(2).map((n) => Math.round(Number(n))).join('x'));
  };
  if (process.env.SCREENSHOTS_DIR) {
    await page.setViewportSize({ width: 794, height: 1123 });
    await page.screenshot({ path: `${process.env.SCREENSHOTS_DIR}/report-print.png` });
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  const first = await mediaBoxes();
  expect(first.length).toBeGreaterThan(1);
  expect(new Set(first)).toEqual(new Set(['595x842']));
  expect(await mediaBoxes()).toEqual(first);
  await page.emulateMedia({ media: 'screen' });
  await expect(page.getByRole('heading', { level: 1, name: 'דוחות' })).toBeVisible();
  await expect(page).toHaveURL(/\/reports\?/);
});

test('user 2026-12-09: "תצוגה מקדימה", three buttons of one size under it; "שמירה כ-PDF" downloads a PDF; both logos in the header', async ({ page, isMobile }) => {
  test.skip(isMobile, 'computers only');
  await loginViaApi(page, BOARD);
  await page.goto('/reports?kind=requests&year=2026&period=year');
  const preview = page.locator('[data-report-preview]');
  await expect(page.getByRole('heading', { level: 2, name: 'תצוגה מקדימה' })).toBeVisible();
  await expect(preview.locator('[data-report-table]').first()).toBeVisible();
  // The institution on the right, Wheelit on the left.
  const inst = (await preview.locator('[data-report-institution]').boundingBox())!;
  const app = (await preview.locator('[data-report-app]').boundingBox())!;
  expect(app.x + app.width).toBeLessThan(inst.x + inst.width);
  // The Wheelit logo – the brand file as it is (2026-12-15), really drawn – on the screen and in the print copy.
  const logo = preview.locator('[data-report-app] [data-app-logo]');
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute('alt', 'Wheelit');
  await expect(logo).toHaveAttribute('src', '/brand/wheelit-logo.svg');
  expect(await logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  // About 36px (≈ 9.5 mm in print), never larger than the institution's logo (2026-12-15).
  const logoHeight = Math.round((await logo.boundingBox())!.height);
  expect(logoHeight).toBeGreaterThanOrEqual(34);
  expect(logoHeight).toBeLessThanOrEqual(38);
  const instLogo = preview.locator('[data-report-institution] img');
  if (await instLogo.count()) expect(logoHeight).toBeLessThanOrEqual(Math.round((await instLogo.boundingBox())!.height));
  await expect(page.locator('[data-report-print] [data-report-app] [data-app-logo]')).toHaveCount(1);
  // The report's name and details are centered under the logos.
  const header = (await preview.locator('[data-report-header]').boundingBox())!;
  for (const part of ['h2', '[data-report-period]', '[data-report-department]', '[data-report-produced]']) {
    const box = (await preview.locator(`[data-report-header] ${part}`).boundingBox())!;
    const text = await preview.locator(`[data-report-header] ${part}`).evaluate((el) => getComputedStyle(el).textAlign);
    expect(text, part).toBe('center');
    expect(Math.abs(box.x + box.width / 2 - (header.x + header.width / 2)), part).toBeLessThan(2);
  }

  // Three buttons of one size, in one row, above "תצוגה מקדימה" (2026-12-09).
  const actions = page.locator('[data-report-actions] button');
  await expect(actions).toHaveText(['הורדה לאקסל', 'הדפסה', 'שמירה כ-PDF']);
  const boxes = await Promise.all((await actions.all()).map((b) => b.boundingBox()));
  const heading = (await page.getByRole('heading', { level: 2, name: 'תצוגה מקדימה' }).boundingBox())!;
  const choice = (await page.locator('[data-report-choice]').boundingBox())!;
  for (const box of boxes) {
    expect(box!.y + box!.height).toBeLessThanOrEqual(heading.y);
    expect(box!.y).toBeGreaterThanOrEqual(choice.y + choice.height);
    expect(Math.abs(box!.y - boxes[0]!.y)).toBeLessThan(1);
    expect(Math.abs(box!.width - boxes[0]!.width)).toBeLessThan(1);
    expect(Math.abs(box!.height - boxes[0]!.height)).toBeLessThan(1);
  }

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'שמירה כ-PDF' }).click()]);
  expect(download.suggestedFilename()).toBe('בקשות לכיסאות – שנה שלמה 2026.pdf');
  const pdf = readFileSync((await download.path())!).toString('latin1');
  expect(pdf.startsWith('%PDF-')).toBe(true);
  expect(new Set([...pdf.matchAll(/\/MediaBox \[([^\]]*)\]/g)].map((m) => m[1]!.split(' ').slice(2).map((n) => Math.round(Number(n))).join('x')))).toEqual(new Set(['595x842']));
  await expect(page.getByTestId('toasts')).toContainText('קובץ ה-PDF ירד.');
});

test('user 2026-12-09: "כולל שמות מטופלים" adds a "מטופל/ת" column and the warning – on the screen, in print and in Excel', async ({ page, isMobile }) => {
  test.skip(isMobile, 'computers only');
  await loginViaApi(page, PHYSIO);
  await page.goto('/reports?kind=inventory&year=2026&period=year');
  const list = page.locator('main [data-report-table="רשימת הכיסאות"]');
  await expect(list).toBeVisible();
  await expect(list.getByRole('columnheader', { name: 'מטופל/ת' })).toHaveCount(0);
  await expect(page.locator('main [data-report-names-warning]')).toHaveCount(0);

  await page.getByRole('checkbox', { name: 'כולל שמות מטופלים' }).click();
  await expect(page.getByRole('checkbox', { name: 'כולל שמות מטופלים' })).toBeChecked();
  await expect(page).toHaveURL(/names=1/);
  await expect(page.locator('main [data-report-names-warning]')).toHaveText('מכיל פרטים מזהים – לשימוש פנימי בלבד');
  await expect(list.getByRole('columnheader', { name: 'מטופל/ת' })).toBeVisible();
  // Demo patients are assigned chairs ("הדגמה מטופל/ת …"); unassigned chairs say "לא משויך".
  await expect(list).toContainText('הדגמה מטופל/ת');
  await expect(list).toContainText('לא משויך');
  await expect(page.locator('[data-report-print] [data-report-names-warning]')).toHaveCount(1);

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'הורדה לאקסל' }).click()]);
  const zip = unzipSync(new Uint8Array(readFileSync((await download.path())!)));
  const xml = strFromU8(zip['xl/worksheets/sheet1.xml']!) + strFromU8(zip['xl/sharedStrings.xml'] ?? new Uint8Array());
  for (const text of ['מכיל פרטים מזהים – לשימוש פנימי בלבד', 'מטופל/ת', 'הדגמה מטופל/ת']) expect(xml, text).toContain(text);

  // Off again: no names anywhere.
  await page.getByRole('checkbox', { name: 'כולל שמות מטופלים' }).click();
  await expect(page.getByRole('checkbox', { name: 'כולל שמות מטופלים' })).not.toBeChecked();
  await expect(list.getByRole('columnheader', { name: 'מטופל/ת' })).toHaveCount(0);
  await expect(list).not.toContainText('הדגמה מטופל/ת');
});
