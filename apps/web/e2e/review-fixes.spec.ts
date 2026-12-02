import { expect, test } from '@playwright/test';
import { ADMIN, loginViaApi, openDepartment, PHYSIO } from './fixtures.ts';

/** Fixes after the Phase 4 review (2026-12-01) that are checked in the browser. */

test('a search keeps the space between words while typing (chairs and patients)', async ({ page }) => {
  await loginViaApi(page, PHYSIO);
  await page.goto('/wheelchairs');
  const chairs = page.getByLabel('חיפוש', { exact: true });
  await chairs.pressSequentially('הדגמה מטופל');
  await expect(chairs).toHaveValue('הדגמה מטופל');
  // The search itself ignores only the spaces at the ends.
  await expect(page).toHaveURL(/q=%D7%94%D7%93%D7%92%D7%9E%D7%94(\+|%20)%D7%9E%D7%98%D7%95%D7%A4%D7%9C/);
  await expect(page.locator('main li a[href^="/wheelchairs/"]').first()).toContainText('הדגמה מטופל/ת');

  await page.goto('/locations');
  const patients = page.getByLabel('חיפוש מטופל/ת');
  await patients.pressSequentially('הדגמה מטופל/ת 0');
  await expect(patients).toHaveValue('הדגמה מטופל/ת 0');
  await expect(page.locator('[data-patient-result^="הדגמה מטופל/ת 0"]').first()).toBeVisible();
});

test('the bell box always stays inside the window', async ({ page, isMobile }) => {
  await loginViaApi(page, ADMIN);
  const widths = isMobile ? [page.viewportSize()!.width] : [1440, 1024, 700];
  for (const width of widths) {
    if (!isMobile) await page.setViewportSize({ width, height: 800 });
    await page.goto('/wheelchairs');
    await page.getByRole('button', { name: /^התראות/ }).click();
    const box = (await page.getByRole('region', { name: 'התראות' }).boundingBox())!;
    expect(box.x, `left edge at ${width}px`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `right edge at ${width}px`).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
  }
});

test('the size select reads right to left like every other field', async ({ page }) => {
  await loginViaApi(page, PHYSIO);
  await openDepartment(page, 'לשם');
  await page.locator('[data-patient-card]').filter({ hasText: 'ללא כיסא' }).first().getByRole('button', { name: /^פעולות עבור/ }).click();
  await page.getByRole('button', { name: 'שיוך כיסא', exact: true }).click();
  const dialog = page.getByRole('dialog');
  for (const label of ['דגם', 'מידה']) {
    await expect(dialog.getByLabel(label, { exact: true })).toHaveCSS('direction', 'rtl');
  }
});
