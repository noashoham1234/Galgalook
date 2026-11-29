import { expect, test } from '@playwright/test';
import { homeHeading, loginViaApi } from './fixtures.ts';

// The app is closed without a login (Phase 2c).
test.beforeEach(async ({ page }) => {
  await loginViaApi(page);
});

test('app loads in Hebrew RTL and the main inventory flow works', async ({ page }, testInfo) => {
  await page.goto('/');

  // Hebrew + RTL document
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page).toHaveTitle('גלגלוק');

  // Dashboard with the visible demo-data badge
  await expect(homeHeading(page)).toBeVisible();
  // Demo badge (icon only on phones, with the explanation as a tooltip) + the full notice.
  await expect(page.getByTitle(/הנתונים במסך זה בדויים/).first()).toBeVisible();
  // The full notice is on the dashboard (computers; a phone starts at the chair list).
  if (testInfo.project.name === 'desktop') await expect(page.getByText(/כל הנתונים במסך זה בדויים/).first()).toBeVisible();

  // Inventory list
  await page.goto('/wheelchairs');
  await expect(page.getByRole('heading', { level: 1, name: 'כיסאות גלגלים' })).toBeVisible();
  await page.getByLabel('חיפוש', { exact: true }).fill('WC-000005');
  const result = page.getByRole('link', { name: /WC-000005/ }).filter({ visible: true }).first();
  await expect(result).toBeVisible();

  // Detail page
  await result.click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('WC-000005');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('WC-000005 – ');
  await expect(page.getByRole('heading', { name: 'מיקום', exact: true })).toBeVisible();
  await expect(page.getByText('מיקום מדווח אחרון')).toHaveCount(0);

  // The page body never scrolls sideways (works at phone width too)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('web app manifest is Hebrew and RTL', async ({ request }) => {
  const response = await request.get('/manifest.webmanifest');
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest.short_name).toBe('גלגלוק');
  expect(manifest.lang).toBe('he');
  expect(manifest.dir).toBe('rtl');
  expect(manifest.display).toBe('standalone');
});

test('smart search, filter tags and multi-select for QR labels', async ({ page, isMobile }) => {
  await page.goto('/wheelchairs');
  await expect(page.getByRole('heading', { level: 1, name: 'כיסאות גלגלים' })).toBeVisible();

  // The removed status no longer exists; the four final statuses are always visible.
  await expect(page.getByText('ממתין לבדיקה')).toHaveCount(0);
  for (const label of ['זמין', 'משויך', 'בתיקון', 'הוצא משימוש']) {
    await expect(page.getByRole('checkbox', { name: label, exact: true })).toBeVisible();
  }

  // Typing just "5" lists every chair whose number contains 5, with WC-000005 first.
  // (Other tests add chairs in parallel, so there may be more than the 4 demo ones.)
  await page.getByLabel('חיפוש', { exact: true }).fill('5');
  await expect(page.getByText(/^\d+ כיסאות$/)).toBeVisible();
  const results = page.getByRole('link', { name: /WC-\d{6}/ }).filter({ visible: true });
  await expect(results.first()).toContainText('WC-000005');
  expect(await results.count()).toBeGreaterThanOrEqual(4);
  for (const text of await results.allTextContents()) expect(/WC-(\d{6})/.exec(text)![1]!.replace(/^0+/, '')).toContain('5');

  // Every active filter is shown as a removable tag.
  await page.getByRole('button', { name: 'הסרת סינון: חיפוש: 5' }).click();
  const available = page.getByRole('checkbox', { name: 'זמין', exact: true });
  await available.click();
  await expect(available).toBeChecked();
  const tag = page.getByRole('button', { name: 'הסרת סינון: סטטוס: זמין' });
  await expect(tag).toBeVisible();
  await page.getByRole('button', { name: 'ניקוי הכול' }).first().click();
  await expect(tag).toHaveCount(0);

  // Select all chairs on the page, then print labels: the print screen gets the selection
  // (computers only – a phone has no selection, see phone-layout.spec.ts).
  if (isMobile) return;
  await page.getByRole('checkbox', { name: 'בחר הכול בעמוד' }).check();
  await expect(page.getByText('נבחרו 12 כיסאות').first()).toBeVisible();
  await page.getByRole('checkbox', { name: 'בחירת WC-000001' }).filter({ visible: true }).uncheck();
  await expect(page.getByText('נבחרו 11 כיסאות').first()).toBeVisible();
  await page.getByRole('button', { name: 'הדפסת מדבקות QR' }).click();
  await expect(page).toHaveURL(/\/labels\?chairs=/);
  await expect(page.getByRole('heading', { level: 1, name: 'הדפסת מדבקות' })).toBeVisible();
  await expect(page.getByText('11 מדבקות')).toBeVisible();
  await expect(page.getByRole('list', { name: 'הכיסאות שיודפסו' })).not.toContainText('WC-000001');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('chair titles, size and location filters', async ({ page }) => {
  await page.goto('/wheelchairs');
  const titles = page.getByRole('link', { name: /WC-\d{6} – / }).filter({ visible: true });
  await expect(titles.first()).toBeVisible();

  // Optional details are not shown in the list.
  await expect(page.getByText('יצרן הדגמה')).toHaveCount(0);

  await page.getByRole('button', { name: 'סינון מתקדם' }).click();
  // Old filters are gone.
  await expect(page.getByLabel('קטגוריה')).toHaveCount(0);
  await expect(page.getByText('גיל הכיסא')).toHaveCount(0);

  // Size: toggle buttons + removable tag.
  const size = page.getByRole('checkbox', { name: '45X40', exact: true });
  await size.click();
  await expect(size).toBeChecked();
  await expect(page.getByRole('button', { name: 'הסרת סינון: מידה: 45X40' })).toBeVisible();
  const rows = page.locator('ul[aria-label="רשימת כיסאות גלגלים"] li');
  await expect(async () => {
    const texts = await rows.allInnerTexts();
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) expect(text).toContain('45X40');
  }).toPass();
  await page.getByRole('button', { name: 'ניקוי הכול' }).first().click();

  // Location = a storage room: only free (or in-repair) chairs kept there.
  await page.getByLabel('מיקום', { exact: true }).selectOption({ label: 'מחסן מבואה' });
  await expect(page.getByRole('button', { name: 'הסרת סינון: מיקום: מחסן מבואה' })).toBeVisible();
  await expect(async () => {
    const texts = await titles.allInnerTexts();
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) expect(t).toMatch(/WC-\d{6} – (פנוי|בתיקון) – מחסן מבואה/);
  }).toPass();

  // Location = a department: chairs of its patients.
  await page.getByLabel('מיקום', { exact: true }).selectOption({ label: 'אחלמה' });
  await expect(async () => {
    const texts = await titles.allInnerTexts();
    expect(texts.length).toBeGreaterThan(0);
    // Patient names are shown "שם משפחה שם פרטי": "הדגמה מטופל/ת 07".
    for (const t of texts) expect(t).toMatch(/WC-\d{6} – הדגמה מטופל\/ת \d+ – (אחלמה|בתיקון)/);
  }).toPass();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('adding a chair requires model, size and storage room', async ({ page, isMobile }) => {
  await page.goto('/wheelchairs/new');
  await page.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByText('יש לבחור דגם')).toBeVisible();
  await expect(page.getByText('יש לבחור מידה')).toBeVisible();
  await expect(page.getByText('יש לבחור מחסן')).toBeVisible();

  await page.getByLabel('דגם').selectOption({ label: 'TIS' });
  await page.getByLabel('מידה (רוחב X עומק)').selectOption({ label: '51X40' });
  await page.getByLabel('מחסן').selectOption({ label: 'מחסן מבואה' });
  await page.getByRole('button', { name: 'שמירה' }).click();

  // Other tests add chairs in parallel, so the new chair's number is not fixed (43 or later).
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toContainText(/WC-0000(4[3-9]|[5-9]\d) – פנוי – מחסן מבואה/);
  // "פרטים נוספים" and the history are on the computer chair page only.
  if (!isMobile) await expect(page.getByText('לא הוזן').first()).toBeVisible();
  await expect(page.getByText(/כיסא חדש נוצר: WC-\d{6}/)).toBeVisible();

  // Saved in the database: still there after a refresh.
  const title = await heading.textContent();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title!);
  if (!isMobile) await expect(page.getByText('קליטה למלאי')).toBeVisible();
});

test('retire is for the physio manager only, and never for an assigned chair', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'retiring is on the computer chair page only');
  // Default login (beforeEach) is the physio manager; WC-000001 is assigned to a patient.
  await page.goto('/wheelchairs');
  await page.getByRole('link', { name: /WC-000001 – / }).filter({ visible: true }).first().click();
  const retire = page.getByRole('button', { name: /הוצאה משימוש/ });
  await expect(retire).toBeDisabled();
  // A reason that is not a permission (the chair is assigned) is still explained.
  await expect(page.getByText('אי אפשר להוציא משימוש כיסא שמשויך למטופל/ת. יש להחזיר אותו קודם למחסן.', { exact: true })).toBeVisible();
});

test('no screen scrolls sideways (larger text, phone and desktop)', async ({ page }) => {
  for (const path of ['/', '/wheelchairs', '/patients', '/locations', '/admin/users']) {
    await page.goto(path);
    await page.locator('h1').first().waitFor();
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(1);
  }
});
