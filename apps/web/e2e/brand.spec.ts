import { expect, test, type Locator, type Page } from '@playwright/test';
import { BOARD, loginViaApi, phoneMenuButton } from './fixtures.ts';

/**
 * The name and the logo (user, 2026-12-15): the app is "Wheelit"; the logo is the brand file as it is
 * (alt="Wheelit") – in the middle of the login screen, white on the navy menu strip, on the white top bar
 * of a phone, in the report header. The old name appears nowhere on the screens.
 */

const OLD = /גלגלוק|GalgaLook|Wheel!t/;

/** Every text a user can meet: what is shown, the title, and the alt / aria-label texts. */
async function texts(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      [document.title, document.body.innerText, ...[...document.querySelectorAll('[alt], [aria-label], [title]')].flatMap((e) => [e.getAttribute('alt'), e.getAttribute('aria-label'), e.getAttribute('title')])]
        .filter(Boolean)
        .join('\n'),
  );
}

async function loaded(page: Page, selector: string, scope: Page | Locator = page) {
  const img = scope.locator(selector).first();
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute('alt', 'Wheelit');
  expect(await img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  return img;
}

test('login screen: the logo in the middle; no old name before logging in', async ({ page }) => {
  await page.goto('/login');
  const logo = await loaded(page, 'img[data-app-logo="color"]');
  await expect(logo).toHaveAttribute('src', '/brand/wheelit-logo.svg');
  const box = (await logo.boundingBox())!;
  const width = page.viewportSize()!.width;
  // Centered (within a few pixels) and whole.
  expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(4);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  // About 40–44px on a computer, 34–36px on a phone (user, 2026-12-15).
  const [low, high] = width < 640 ? [34, 36] : [40, 44];
  expect(box.height).toBeGreaterThanOrEqual(low);
  expect(box.height).toBeLessThanOrEqual(high);
  expect(await texts(page)).not.toMatch(OLD);
  await page.goto('/accessibility');
  await loaded(page, 'img[data-app-logo]');
  expect(await texts(page)).not.toMatch(OLD);
});

test('inside the app: the navy-strip logo on the menu, the name nowhere old', async ({ page, isMobile }) => {
  await loginViaApi(page, BOARD);
  for (const path of ['/dashboard', '/locations', '/wheelchairs', '/physio-requests']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await texts(page), path).not.toMatch(OLD);
  }
  if (isMobile) {
    await loaded(page, 'header img[data-app-logo="color"]');
    await phoneMenuButton(page).click();
  }
  const menu = isMobile ? page.getByRole('dialog', { name: 'תפריט' }) : page.locator('aside');
  const white = await loaded(page, 'img[data-app-logo="bar"]', menu);
  if (process.env.SCREENSHOTS_DIR) await page.screenshot({ path: `${process.env.SCREENSHOTS_DIR}/menu-${isMobile ? 'phone' : 'computer'}.png` });
  await expect(white).toHaveAttribute('src', '/brand/wheelit-logo-bar.svg');
  // About 26–28px (user, 2026-12-15), in the file's own proportions (viewBox 4465 × 1050).
  const bar = (await white.boundingBox())!;
  expect(bar.height).toBeGreaterThanOrEqual(26);
  expect(bar.height).toBeLessThanOrEqual(28);
  expect(Math.abs(bar.width / bar.height - 4465 / 1050)).toBeLessThan(0.1);
  expect(await texts(page)).not.toMatch(OLD);
});
