import { expect, test } from '@playwright/test';
import { ADMIN, BOARD, loginViaApi, PHYSIO } from './fixtures.ts';

/** The new dashboard (2026-12-07). Computers only (a phone opens "מחלקות"). */

test.skip(({ isMobile }) => isMobile, 'the dashboard is for computers');

test('cards, status bar, chart with patients, "מה דורש טיפול היום", storage rooms, free stock table', async ({ page }) => {
  await loginViaApi(page, ADMIN);
  await page.goto('/');
  const cards = page.getByRole('region', { name: 'סיכום מצב המלאי' });
  await expect(cards.getByRole('link')).toHaveCount(7);
  await expect(cards.getByRole('link', { name: /משויכים/ })).toContainText(/ניצולת \d+%/);

  // The status bar: 4 legend entries, each a link to the filtered list.
  const bar = page.locator('[data-status-bar]');
  await expect(bar.locator('[data-status-legend]')).toHaveCount(4);
  await expect(bar.locator('[data-status-legend="available"]')).toHaveAttribute('href', '/wheelchairs?status=available');

  // The department table (for screen readers in chart view) has the patients column.
  await expect(page.locator('[data-patients-cell]')).toHaveCount(10);
  await expect(page.getByRole('list', { name: 'מקרא דגמים' })).toContainText('מטופלים במוסד');

  await expect(page.locator('[data-attention]')).toBeVisible();
  await expect(page.locator('[data-storage-row]')).toHaveCount(3);

  // A number in the free stock table opens the chair list: that model, that size, available.
  const number = page.locator('[data-free-stock] td a').first();
  await number.click();
  await expect(page).toHaveURL(/\/wheelchairs\?status=available&model=[^&]+&size=/);
  await expect(page.getByRole('heading', { level: 1, name: 'כיסאות גלגלים' })).toBeVisible();

  // The private chairs card opens the list filtered to private chairs.
  await page.goto('/');
  await page.getByRole('region', { name: 'סיכום מצב המלאי' }).getByRole('link', { name: /כיסאות פרטיים/ }).click();
  await expect(page).toHaveURL(/own=private/);
  await expect(page.getByText('כיסאות פרטיים', { exact: true })).toBeVisible();
});

test('"מה דורש טיפול היום" is for the physio manager only (2026-12-08); others get the storage rooms across', async ({ page }) => {
  for (const user of [PHYSIO, BOARD]) {
    await loginViaApi(page, user);
    await page.goto('/');
    await expect(page.locator('[data-storage-counts]')).toBeVisible();
    await expect(page.locator('[data-attention]')).toHaveCount(0);
  }
  await expect(page.locator('a[href="/requests"]').first()).toBeAttached();
  await loginViaApi(page, PHYSIO);
  await page.goto('/');
  await expect(page.locator('[data-storage-counts]')).toBeVisible();
  await expect(page.locator('a[href="/requests"]')).toHaveCount(0);
});
