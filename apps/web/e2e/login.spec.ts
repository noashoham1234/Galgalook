import { expect, test } from '@playwright/test';
import { ADMIN, openAccountMenu, tempUser } from './fixtures.ts';

test('login: redirect, wrong password, success, reload, logout', async ({ page }) => {
  // Not logged in → the login page, and back to the requested page afterwards.
  await page.goto('/wheelchairs');
  await expect(page).toHaveURL(/\/login\?next=%2Fwheelchairs/);
  await expect(page.getByRole('heading', { level: 1, name: 'כניסה למערכת' })).toBeVisible();

  // Empty form → Hebrew field messages.
  await page.getByRole('button', { name: 'כניסה' }).click();
  await expect(page.getByText('יש להזין שם משתמש')).toBeVisible();

  // Wrong password → one clear message.
  await page.getByLabel('שם משתמש').fill(ADMIN.username);
  await page.getByLabel('סיסמה', { exact: true }).fill('wrong-password-1');
  await page.getByRole('button', { name: 'כניסה' }).click();
  await expect(page.getByRole('alert')).toHaveText('שם המשתמש או הסיסמה שגויים');

  // Show-password button.
  await page.getByRole('button', { name: 'הצגת הסיסמה' }).click();
  await expect(page.getByLabel('סיסמה', { exact: true })).toHaveAttribute('type', 'text');

  // Correct password (username typed with capitals and spaces) → the requested page.
  await page.getByLabel('שם משתמש').fill(`  ${ADMIN.username.toUpperCase()} `);
  await page.getByLabel('סיסמה', { exact: true }).fill(ADMIN.password);
  await page.getByRole('button', { name: 'כניסה' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'כיסאות גלגלים' })).toBeVisible();

  // A reload keeps the user logged in (refresh cookie).
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'כיסאות גלגלים' })).toBeVisible();

  // Name and role in the account panel, then log out.
  await openAccountMenu(page);
  const account = page.getByRole('region', { name: 'החשבון שלי' }).filter({ visible: true });
  await expect(account).toContainText(ADMIN.fullName);
  await expect(account).toContainText('מנהל/ת פיזיותרפיה');
  await account.getByRole('button', { name: 'יציאה' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'כניסה למערכת' })).toBeVisible();
  await expect(page.getByText('יצאת מהמערכת.')).toBeVisible();

  // After logout, the app is closed again – also after a reload.
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
});

test('a temporary password must be changed before using the app', async ({ page }, testInfo) => {
  const user = tempUser(testInfo);
  await page.goto('/login');
  await page.getByLabel('שם משתמש').fill(user.username);
  await page.getByLabel('סיסמה', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'כניסה' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'בחירת סיסמה חדשה' })).toBeVisible();
  // The rest of the app stays closed until the password is changed.
  await page.goto('/wheelchairs');
  await expect(page.getByRole('heading', { level: 1, name: 'בחירת סיסמה חדשה' })).toBeVisible();

  await page.getByLabel('הסיסמה הזמנית').fill(user.password);
  await page.getByLabel('סיסמה חדשה', { exact: true }).fill('short');
  await page.getByLabel('הקלדה חוזרת של הסיסמה החדשה').fill('short');
  await page.getByRole('button', { name: 'שמירת הסיסמה' }).click();
  await expect(page.getByText('הסיסמה צריכה להכיל לפחות 10 תווים')).toBeVisible();

  await page.getByLabel('סיסמה חדשה', { exact: true }).fill('my-new-password-1');
  await page.getByLabel('הקלדה חוזרת של הסיסמה החדשה').fill('my-new-password-1');
  await page.getByRole('button', { name: 'שמירת הסיסמה' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'לוח בקרה' })).toBeVisible();
  await expect(page.getByText('הסיסמה הוחלפה בהצלחה')).toBeVisible();
});
