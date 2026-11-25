import { expect, test, type Page } from '@playwright/test';
import { ADMIN, BOARD, loginViaApi, logoutAllUser, PHYSIO } from './fixtures.ts';

/** Logs in through the login form in a fresh page. */
async function loginWithForm(page: Page, fullName: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('שם מלא').fill(fullName);
  await page.getByLabel('סיסמה', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'כניסה' }).click();
}

test('manager: add a user (temporary password shown once), then deactivate; both appear in the log', async ({ page, browser }, testInfo) => {
  const fullName = `עובד חדש ${testInfo.project.name}`;
  await loginViaApi(page, ADMIN);
  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { level: 1, name: 'ניהול משתמשים' })).toBeVisible();

  // Add.
  await page.getByRole('button', { name: 'הוספת משתמש' }).click();
  const add = page.getByRole('dialog', { name: 'הוספת משתמש' });
  await add.getByRole('button', { name: 'הוספה' }).click();
  await expect(add.getByText('יש להזין שם מלא')).toBeVisible();
  // The full name is the login name: an existing name is refused with a clear message.
  await add.getByLabel('שם מלא').fill(`  ${ADMIN.fullName} `);
  await add.getByRole('button', { name: 'הוספה' }).click();
  await expect(add.getByText('כבר קיים/ת עובד/ת בשם הזה')).toBeVisible();
  await add.getByLabel('שם מלא').fill(fullName);
  await add.getByLabel('טלפון נייד').fill('03-1234567');
  await add.getByRole('button', { name: 'הוספה' }).click();
  await expect(add.getByText('מספר טלפון נייד לא תקין')).toBeVisible();
  await add.getByLabel('טלפון נייד').fill('050-123-4567');
  await add.getByLabel('תפקיד').selectOption({ label: 'פיזיותרפיסט/ית' });
  await add.getByRole('button', { name: 'הוספה' }).click();

  const shown = page.getByRole('alertdialog', { name: 'המשתמש נוסף' });
  const temporaryPassword = (await shown.getByTestId('temporary-password').textContent())!.trim();
  expect(temporaryPassword).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  // Ready-made message to the user's phone (the manager presses "send" in their own app).
  const text = `שלום ${fullName}, נפתח לך משתמש במערכת גלגלוק. שם לכניסה: ${fullName}. סיסמה זמנית: ${temporaryPassword}. בכניסה הראשונה תתבקש/י לבחור סיסמה חדשה.`;
  await expect(shown.getByRole('link', { name: 'שליחה בוואטסאפ' })).toHaveAttribute('href', `https://wa.me/972501234567?text=${encodeURIComponent(text)}`);
  await expect(shown.getByRole('link', { name: 'שליחה ב-SMS' })).toHaveAttribute('href', `sms:+972501234567?&body=${encodeURIComponent(text)}`);
  await shown.getByRole('button', { name: 'סיימתי' }).click();

  const row = page.getByRole('listitem').filter({ hasText: fullName });
  await expect(row).toContainText('סיסמה זמנית');
  await expect(row).toContainText('עדיין לא נכנס/ה');
  await expect(row).toContainText('050-123-4567');

  // The new user logs in with the temporary password → must choose a new one.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await loginWithForm(otherPage, fullName, temporaryPassword);
  await expect(otherPage.getByRole('heading', { level: 1, name: 'בחירת סיסמה חדשה' })).toBeVisible();

  // Deactivate (with confirmation) → the other browser is logged out and cannot log in.
  await row.getByRole('button', { name: `פעולות עבור ${fullName}` }).click();
  await row.getByRole('button', { name: 'השבתה' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'השבתה' }).click();
  await expect(page.getByText(`${fullName} הושבת/ה ונותק/ה מכל המכשירים`)).toBeVisible();
  await page.getByLabel('סטטוס').selectOption({ label: 'מושבתים' });
  await expect(page.getByRole('listitem').filter({ hasText: fullName })).toContainText('מושבת/ת');

  await loginWithForm(otherPage, fullName, temporaryPassword);
  await expect(otherPage.getByRole('alert')).toContainText('המשתמש הושבת');
  await other.close();

  // The log.
  await page.getByRole('tab', { name: 'יומן שינויים' }).click();
  const log = page.getByRole('region', { name: 'יומן שינויים' });
  await expect(log).toContainText(`${ADMIN.fullName} הוסיף/ה את ${fullName}`);
  await expect(log).toContainText(`${ADMIN.fullName} השבית/ה את ${fullName}`);
});

test('manager cannot deactivate or change the role of themselves (shown with the reason)', async ({ page }) => {
  await loginViaApi(page, ADMIN);
  await page.goto('/admin/users');
  const me = page.getByRole('listitem').filter({ hasText: '(את/ה)' });
  await me.getByRole('button', { name: /פעולות עבור/ }).click();
  await expect(me.getByRole('button', { name: /השבתה/ })).toBeDisabled();
  await expect(me.getByText('אי אפשר להשבית את עצמך')).toBeVisible();
  await me.getByRole('button', { name: 'עריכת פרטים ותפקיד' }).click();
  const edit = page.getByRole('dialog', { name: /עריכת/ });
  await expect(edit.getByLabel('תפקיד')).toBeDisabled();
  await expect(edit.getByText('אי אפשר לשנות את התפקיד של עצמך.')).toBeVisible();
});

test('physiotherapist: no reports and no user management (menu hidden, page refused)', async ({ page }) => {
  await loginViaApi(page, PHYSIO);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'לוח בקרה' })).toBeVisible();
  const more = page.getByRole('button', { name: 'עוד' });
  if (await more.isVisible()) await more.click();
  const nav = page.getByRole('navigation', { name: 'ניווט ראשי' }).filter({ visible: true });
  await expect(nav.getByRole('link', { name: /כיסאות גלגלים/ })).toBeVisible();
  await expect(nav.getByRole('link', { name: /דוחות/ })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: /ניהול משתמשים/ })).toHaveCount(0);

  await page.goto('/admin/users');
  await expect(page.getByText('אין לך הרשאה לצפות בעמוד הזה.')).toBeVisible();
});

test('management: view-only on chairs (greyed out with the reason), may manage users', async ({ page }) => {
  await loginViaApi(page, BOARD);
  await page.goto('/wheelchairs');
  const add = page.getByRole('button', { name: /הוספת כיסא/ });
  await expect(add).toBeDisabled();
  await expect(page.getByText('להנהלה הרשאת צפייה בלבד.').first()).toBeVisible();
  await page.goto('/wheelchairs/new');
  await expect(page.getByText('אין לך הרשאה לצפות בעמוד הזה.')).toBeVisible();
  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { level: 1, name: 'ניהול משתמשים' })).toBeVisible();
});

test('"יציאה מכל המכשירים" from the top-bar menu ends the other devices too', async ({ page, browser }, testInfo) => {
  const user = logoutAllUser(testInfo);
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await loginViaApi(other, user);
  await other.goto('/');
  await expect(other.getByRole('heading', { level: 1, name: 'לוח בקרה' })).toBeVisible();

  await loginViaApi(page, user);
  await page.goto('/');
  await page.getByRole('button', { name: /תפריט החשבון/ }).click();
  await page.getByRole('button', { name: 'יציאה מכל המכשירים' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'יציאה מכל המכשירים' }).click();
  await expect(page.getByText('יצאת מכל המכשירים.')).toBeVisible();

  // The other device is logged out at its next request.
  await other.reload();
  await expect(other.getByRole('heading', { level: 1, name: 'כניסה למערכת' })).toBeVisible();
  await otherContext.close();
});
