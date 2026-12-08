import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { ADMIN, loginViaApi } from './fixtures.ts';

/**
 * Printing makes exactly as many sheets as label pages (2026-12-08: an iPhone printed one name label on
 * two sheets, the second empty). Runs in Chrome (computer, Android phone) AND in WebKit – the engine of
 * Safari – as an iPhone (project "iphone"). A browser's print window cannot be opened from a test, so the
 * test lays the page out for print (A4 width, print media) and checks what decides the number of sheets:
 * everything printed together is SHORTER than its pages (a page exactly as tall as the sheet can round
 * up to one more sheet), each page is shorter than a sheet, and nothing is wider than the sheet.
 */

const MM = 96 / 25.4; // CSS pixels per millimetre
const A4 = { w: 210 * MM, h: 297 * MM };

async function idsFor(request: APIRequestContext) {
  const login = await request.post('/api/v1/auth/login', { headers: { 'x-galgalook-client': 'web' }, data: ADMIN });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const patients = (await (await request.get('/api/v1/patients?q=הדגמה', { headers })).json()) as Array<{ id: string }>;
  const chairs = (await (await request.get('/api/v1/wheelchairs?pageSize=20', { headers })).json()) as { items: Array<{ id: string }> };
  return { patients: patients.map((p) => p.id), chairs: chairs.items.map((c) => c.id) };
}

/** Lays the screen out as the printer does and measures it. */
async function printLayout(page: Page) {
  await page.setViewportSize({ width: Math.floor(A4.w), height: Math.floor(A4.h) });
  await page.emulateMedia({ media: 'print' });
  return page.evaluate(() => {
    const pages = [...document.querySelectorAll<SVGElement | HTMLElement>('.print-page')];
    const root = document.documentElement;
    return {
      pages: pages.length,
      heights: pages.map((p) => p.getBoundingClientRect().height),
      widths: pages.map((p) => p.getBoundingClientRect().width),
      contentHeight: Math.max(root.scrollHeight, document.body.scrollHeight),
      contentWidth: Math.max(root.scrollWidth, document.body.scrollWidth),
    };
  });
}

function expectSheets(m: Awaited<ReturnType<typeof printLayout>>, sheets: number) {
  expect(m.pages).toBe(sheets);
  for (const h of m.heights) expect(h).toBeLessThan(A4.h - 0.5);
  for (const w of m.widths) expect(w).toBeLessThan(A4.w);
  // The content is shorter than its sheets (never one more), and longer than one sheet fewer (none missing).
  expect(m.contentHeight).toBeLessThanOrEqual(sheets * A4.h - 0.5);
  expect(m.contentHeight).toBeGreaterThan((sheets - 1) * A4.h);
  expect(Math.ceil(m.contentHeight / A4.h)).toBe(sheets);
  expect(m.contentWidth).toBeLessThanOrEqual(Math.ceil(A4.w));
}

test('one name label → one sheet; three → two sheets (2 per A4)', async ({ page, request }) => {
  const ids = await idsFor(request);
  await loginViaApi(page, ADMIN);
  await page.goto(`/labels?patients=${ids.patients[0]}`);
  await expect(page.getByTestId('label-page-preview').first()).toBeVisible();
  expectSheets(await printLayout(page), 1);

  await page.emulateMedia({ media: 'screen' });
  await page.goto(`/labels?patients=${ids.patients.slice(0, 3).join(',')}`);
  await expect(page.getByTestId('label-page-preview').first()).toBeVisible();
  expectSheets(await printLayout(page), 2);
});

test('barcodes: one chair → one sheet; seven chairs (6 per A4) → two sheets', async ({ page, request }) => {
  const ids = await idsFor(request);
  await loginViaApi(page, ADMIN);
  await page.goto(`/labels?chairs=${ids.chairs[0]}`);
  await expect(page.getByTestId('label-page-preview').first()).toBeVisible();
  expectSheets(await printLayout(page), 1);

  await page.emulateMedia({ media: 'screen' });
  await page.goto(`/labels?chairs=${ids.chairs.slice(0, 7).join(',')}`);
  await expect(page.getByTestId('label-page-preview').first()).toBeVisible();
  expectSheets(await printLayout(page), 2);
});
