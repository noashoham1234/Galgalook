import { writeFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { ADMIN, loginViaApi, phoneMenuButton } from './fixtures.ts';

/**
 * Phase 6c – accessibility. axe (WCAG 2.0 A + AA – the basis of the Israeli standard IS 5568) on
 * every screen, on a computer and on a phone, plus the main dialogs and menus. Any violation fails
 * the test with the rule, the element and the screen. `A11Y_REPORT=<file>` also writes them all.
 */

const TAGS = ['wcag2a', 'wcag2aa'];

interface Found {
  screen: string;
  rule: string;
  impact: string | null | undefined;
  help: string;
  targets: string[];
}

async function scan(page: Page, screen: string, found: Found[], include?: string) {
  await page.waitForLoadState('networkidle');
  let builder = new AxeBuilder({ page }).withTags(TAGS);
  if (include) builder = builder.include(include);
  const result = await builder.analyze();
  for (const v of result.violations) {
    found.push({ screen, rule: v.id, impact: v.impact, help: v.help, targets: v.nodes.slice(0, 5).map((n) => n.target.join(' ')) });
  }
}

async function ids(page: Page) {
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: ADMIN.fullName, password: ADMIN.password },
  });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const chairs = await (await page.request.get('/api/v1/wheelchairs?status=assigned', { headers })).json();
  const patients = await (await page.request.get('/api/v1/patients', { headers })).json();
  const catalogs = await (await page.request.get('/api/v1/catalogs', { headers })).json();
  // A deactivated accessory, so "ציוד נלווה" is always checked with one (its row once failed the contrast rule).
  const accessories: Array<{ id: string; name: string; active: boolean }> = await (await page.request.get('/api/v1/accessories', { headers })).json();
  if (!accessories.some((a) => !a.active)) {
    const created: Array<{ id: string; name: string }> = await (
      await page.request.post('/api/v1/accessories', { headers, data: { name: `מושבת לבדיקת נגישות ${Date.now() % 100000}` } })
    ).json();
    // The other project may have created it at the same moment (409): then it already exists.
    const row = (Array.isArray(created) ? created : []).find((a) => a.name.startsWith('מושבת לבדיקת נגישות'));
    if (row) await page.request.patch(`/api/v1/accessories/${row.id}`, { headers, data: { active: false } });
  }
  return {
    chairId: chairs.items[0].id as string,
    patientId: patients[0].id as string,
    departmentId: catalogs.departments.find((d: { name: string }) => d.name === 'ספיר').id as string,
    storageId: catalogs.locations.find((l: { type: string }) => l.type === 'storage').id as string,
  };
}

function report(found: Found[], testInfo: TestInfo) {
  if (process.env.A11Y_REPORT) writeFileSync(`${process.env.A11Y_REPORT}-${testInfo.project.name}.json`, JSON.stringify(found, null, 2));
  expect(found.map((f) => `${f.screen}: ${f.rule} (${f.impact}) – ${f.help} → ${f.targets.join(' | ')}`)).toEqual([]);
}

test('no WCAG 2.0 AA violations on the screens before login', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'iphone', 'Chrome projects');
  const found: Found[] = [];
  for (const [screen, path] of [
    ['כניסה', '/login'],
    ['שכחתי סיסמה', '/forgot-password'],
    ['הצהרת נגישות', '/accessibility'],
  ] as const) {
    await page.goto(path);
    await page.locator('h1').first().waitFor();
    await scan(page, screen, found);
  }
  report(found, testInfo);
});

test('no WCAG 2.0 AA violations on any screen of the app (physio manager – sees every screen)', async ({ page, isMobile }, testInfo) => {
  test.skip(testInfo.project.name === 'iphone', 'Chrome projects');
  test.setTimeout(240_000);
  const { chairId, patientId, departmentId, storageId } = await ids(page);
  await loginViaApi(page, ADMIN);
  const found: Found[] = [];
  const screens: Array<[string, string]> = [
    ['מחלקות', '/locations'],
    ['דף מחלקה', `/locations/department/${departmentId}`],
    ['דף מחסן', `/locations/storage/${storageId}`],
    ['דף מטופל/ת', `/patients/${patientId}`],
    ['כיסאות גלגלים', '/wheelchairs'],
    ['דף כיסא', `/wheelchairs/${chairId}`],
    ['הוספת כיסא', '/wheelchairs/new'],
    ['עריכת כיסא', `/wheelchairs/${chairId}/edit`],
    ['הוספת כיסאות', '/wheelchairs/add'],
    ['הדפסת מדבקות', '/labels'],
    ['ברקודים', `/labels?chairs=${chairId}`],
    ['מדבקות שם', `/labels?patients=${patientId}`],
    ['בקשות לכיסאות', '/requests'],
    ['ציוד נלווה', '/admin/accessories'],
    ['תחזוקה', '/maintenance'],
    ['ספירת מלאי', '/stocktake'],
    ['החלפת סיסמה', '/change-password'],
  ];
  if (isMobile) screens.push(['סריקת ברקוד', '/scan']);
  else
    screens.push(
      ['לוח בקרה', '/'],
      ['דוחות', '/reports?kind=inventory&year=2026&period=year'],
      ['הגדרות מוסד', '/admin/institution'],
      ['ניהול משתמשים', '/admin/users'],
    );
  for (const [screen, path] of screens) {
    await page.goto(path);
    await page.locator('h1').first().waitFor();
    await scan(page, screen, found);
  }

  // Menus, the bell and a few dialogs.
  await page.goto('/locations');
  await page.locator('h1').first().waitFor();
  await page.getByRole('button', { name: /^התראות/ }).click();
  await scan(page, 'התראות', found);
  await page.keyboard.press('Escape');
  if (isMobile) {
    await phoneMenuButton(page).click();
    await scan(page, 'תפריט (טלפון)', found);
    await page.keyboard.press('Escape');
  }
  await page.goto(`/locations/department/${departmentId}`);
  await page.locator('[data-banner-action]').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await scan(page, 'הוספת מטופל/ת (חלון)', found);
  await page.keyboard.press('Escape');
  await page.goto(`/patients/${patientId}`);
  await page.locator('h1').first().waitFor();
  if (!isMobile) {
    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'הוספת משתמש' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await scan(page, 'הוספת משתמש (חלון)', found);
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'יומן שינויים' }).click();
    await scan(page, 'יומן שינויים', found);
  }
  report(found, testInfo);
});

test('"הצהרת נגישות" is public, linked from the login screen and the menu; the coordinator comes from "הגדרות מוסד"', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the settings are one shared row – one project changes them');
  // Public: no login.
  await page.goto('/login');
  await page.getByRole('link', { name: 'הצהרת נגישות' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'הצהרת נגישות' })).toBeVisible();
  await expect(page.locator('[data-accessibility-statement]')).toContainText('תקן ישראלי 5568');

  await loginViaApi(page, ADMIN);
  await page.goto('/admin/institution');
  const card = page.locator('[data-accessibility-settings]');
  await card.getByLabel('שם רכז/ת הנגישות').fill('רכזת נגישות לבדיקה');
  await card.getByLabel('טלפון').fill('03-7654321');
  await card.getByLabel('דוא"ל').fill('nope');
  await page.getByRole('button', { name: 'שמירה' }).click();
  await expect(card.getByText('כתובת דוא"ל לא תקינה')).toBeVisible();
  await card.getByLabel('דוא"ל').fill('access@example.org');
  await page.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByTestId('toasts')).toContainText('הגדרות המוסד נשמרו');

  // From the side menu.
  await page.goto('/wheelchairs');
  await page.getByRole('link', { name: 'הצהרת נגישות' }).click();
  const coordinator = page.locator('[data-coordinator]');
  await expect(coordinator).toContainText('רכזת נגישות לבדיקה');
  await expect(coordinator.getByRole('link', { name: '03-7654321' })).toHaveAttribute('href', 'tel:037654321');
  await expect(coordinator.getByRole('link', { name: 'access@example.org' })).toHaveAttribute('href', 'mailto:access@example.org');

  // Back to empty, for the other tests.
  await page.goto('/admin/institution');
  for (const label of ['שם רכז/ת הנגישות', 'טלפון', 'דוא"ל']) await card.getByLabel(label).fill('');
  await page.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByTestId('toasts')).toContainText('הגדרות המוסד נשמרו');
  await page.goto('/accessibility');
  await expect(page.locator('[data-no-coordinator]')).toBeVisible();
});

test('keyboard: the skip link comes first and moves to the content; Esc closes the bell and the focus goes back to it', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'iphone', 'Chrome projects');
  await loginViaApi(page, ADMIN);
  await page.goto('/wheelchairs');
  await page.locator('h1').first().waitFor();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'דילוג לתוכן הראשי' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
  expect(await page.evaluate(() => document.activeElement?.closest('main') !== null || document.activeElement?.id === 'main')).toBe(true);

  const bell = page.getByRole('button', { name: /^התראות/ });
  await bell.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'התראות' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'התראות' })).toBeHidden();
  await expect(bell).toBeFocused();
});

test('200% zoom (a computer window of 640 px – the same as 1280 px at 200%): nothing sticks out sideways on the main screens', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a computer with the browser zoomed in');
  await page.setViewportSize({ width: 640, height: 500 });
  await loginViaApi(page, ADMIN);
  for (const path of ['/locations', '/wheelchairs', '/wheelchairs/add', '/labels', '/requests', '/maintenance', '/stocktake', '/accessibility']) {
    await page.goto(path);
    await page.locator('h1').first().waitFor();
    await page.waitForLoadState('networkidle');
    const out = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const scroller = (el: Element | null): boolean => {
        for (let e = el; e; e = e.parentElement) {
          const o = getComputedStyle(e).overflowX;
          if (o === 'auto' || o === 'scroll') return true;
        }
        return false;
      };
      return [...document.querySelectorAll('main *')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.right > width + 1 || r.left < -1) && !el.closest('.sr-only') && !scroller(el.parentElement);
        })
        .slice(0, 3)
        .map((el) => `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}"`);
    });
    expect(out, path).toEqual([]);
  }
});

test('"one door" (2026-12-09): no WCAG 2.0 AA violations in the patient window, every step of the flow and "למי לשייך את [קוד]?"', async ({ page, isMobile }, testInfo) => {
  const { departmentId } = await ids(page);
  await loginViaApi(page, ADMIN);
  const found: Found[] = [];
  const cancel = async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };

  // The department page: cards with the chair band and the main button (+ the free-chairs drawer on a computer).
  await page.goto(`/locations/department/${departmentId}`);
  await expect(page.locator('[data-patient-card]').first()).toBeVisible();
  if (!isMobile) await page.locator('[data-free-chairs-toggle]').click();
  await scan(page, 'דף מחלקה – כרטיסי מטופלים', found);

  // The patient window.
  await page.locator('[data-patient-open]').first().click();
  await expect(page.locator('[data-patient-window]')).toBeVisible();
  await scan(page, 'חלון המטופל/ת', found);
  await cancel();

  // A replacement: step 1 (the chairs), step 2 (the old chair), the review. Nothing is saved.
  const replace = page.locator('[data-main-action="replace"]').first();
  if (await replace.count()) {
    await replace.click();
    const flow = page.getByRole('dialog');
    await expect(flow.locator('[data-flow-chair]').first()).toBeVisible();
    await scan(page, 'שיוך – בחירת כיסא', found);
    await flow.locator('[data-flow-chair]').first().click();
    await flow.locator('[data-flow-next]').click();
    await flow.locator('[data-flow-choice="storage"]').click();
    await scan(page, 'שיוך – מה עם הכיסא הקודם', found);
    await flow.getByRole('radio').first().check();
    await flow.locator('[data-flow-next]').click();
    await expect(flow.locator('[data-flow-review]')).toBeVisible();
    await scan(page, 'שיוך – לבדוק לפני ששומרים', found);
    await cancel();
  }

  // A chair of another patient: "מה יהיה עם [שם]?".
  const assign = page.locator('[data-main-action="assign"]').first();
  if (await assign.count()) {
    await assign.click();
    const flow = page.getByRole('dialog');
    await flow.locator('[data-flow-folded="held"] button').first().click();
    const held = flow.locator('[data-flow-folded="held"] [data-flow-chair]').first();
    if (await held.count()) {
      await held.click();
      await flow.locator('[data-flow-next]').click();
      await expect(flow.locator('[data-flow-choice="wait"]')).toBeVisible();
      await scan(page, 'שיוך – כיסא של מטופל/ת אחר/ת', found);
    }
    await cancel();
  }

  // Chair first (the chair page of a free chair): "למי לשייך את [קוד]?".
  await page.goto('/wheelchairs?status=available');
  await page.locator('main a[href^="/wheelchairs/"]', { hasText: /WC-\d+ – פנוי/ }).first().click();
  await page.getByRole('button', { name: 'שיוך למטופל/ת' }).click();
  await expect(page.locator('[data-flow-chair-summary]')).toBeVisible();
  await expect(page.locator('[data-flow-patient]').first()).toBeVisible();
  await scan(page, 'למי לשייך את הכיסא', found);
  await cancel();
  report(found, testInfo);
});
