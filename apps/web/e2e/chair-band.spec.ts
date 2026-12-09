import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginViaApi, PHYSIO } from './fixtures.ts';

/**
 * The chair band (after the "one door" review, 2026-12-09): with the LONGEST model name and a chair in
 * repair, on a phone and on a computer, no text is cut and no text sits on other text – on the
 * department card, in the patient window and on the patient page.
 */

const LONGEST_MODEL = 'כורסא גריאטרית מרופדת';

async function setUp(page: Page, project: string) {
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { 'x-galgalook-client': 'web' },
    data: { fullName: PHYSIO.fullName, password: PHYSIO.password },
  });
  const headers = { 'x-galgalook-client': 'web', Authorization: `Bearer ${(await login.json()).accessToken}` };
  const call = async <T,>(path: string, data?: object): Promise<T> => {
    const res = data ? await page.request.post(`/api/v1${path}`, { headers, data }) : await page.request.get(`/api/v1${path}`, { headers });
    expect(res.status(), await res.text()).toBeLessThan(400);
    return (await res.json()) as T;
  };
  const catalogs = await call<{
    models: Array<{ id: string; name: string }>;
    seatSizes: Array<{ id: string }>;
    departments: Array<{ id: string; name: string }>;
    locations: Array<{ id: string; name: string }>;
  }>('/catalogs');
  const chair = await call<{ id: string; assetCode: string }>('/wheelchairs', {
    modelId: catalogs.models.find((m) => m.name === LONGEST_MODEL)!.id,
    seatSizeId: catalogs.seatSizes[0]!.id,
    condition: 'ready',
    storageLocationId: catalogs.locations.find((l) => l.name === 'מחסן פיזיותרפיה')!.id,
    manufacturer: '',
    serialNumber: '',
    acquisitionDate: '',
    footrestType: '',
    armrestType: '',
    accessoryIds: [],
    notes: '',
  });
  const department = catalogs.departments.find((d) => d.name === 'שוהם')!;
  const patient = await call<{ id: string; displayName: string }>('/patients', {
    firstName: `פס ${project} ${Date.now() % 100000}`,
    lastName: 'ארוכשם',
    departmentId: department.id,
    active: true,
    allowDuplicateName: true,
  });
  await call('/assignments', { wheelchairId: chair.id, patientId: patient.id });
  await call(`/wheelchairs/${chair.id}/repairs`, { note: null });
  return { chair, patient, department };
}

/** No text element of the band is cut (scrolls inside) and no two of its lines overlap. */
async function expectBandReadable(band: Locator, code: string) {
  await expect(band).toBeVisible();
  await expect(band).toHaveAttribute('data-chair-state', 'repair');
  await expect(band.locator('[data-band-code]')).toHaveText(code);
  await expect(band.locator('[data-band-model]')).toContainText(LONGEST_MODEL);
  await expect(band.locator('[data-band-tags]')).toContainText('בתיקון');
  const parts = await band.evaluate((el) =>
    ['[data-band-code]', '[data-band-model]', '[data-band-tags]'].map((sel) => {
      const node = el.querySelector(sel) as HTMLElement;
      const r = node.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return {
        sel,
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        cut: node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1,
        inside: r.left >= box.left - 1 && r.right <= box.right + 1 && r.bottom <= box.bottom + 1,
      };
    }),
  );
  for (const p of parts) {
    expect(p.cut, `${p.sel} is cut`).toBe(false);
    expect(p.inside, `${p.sel} sticks out of the band`).toBe(true);
  }
  // Each line below the one before (never on top of it).
  for (let i = 1; i < parts.length; i++) expect(parts[i]!.top, `${parts[i]!.sel} overlaps ${parts[i - 1]!.sel}`).toBeGreaterThanOrEqual(parts[i - 1]!.bottom - 1);
}

test('the chair band: the longest model and "בתיקון" are never cut or on top of each other (card, window, patient page)', async ({ page }, testInfo) => {
  const { chair, patient, department } = await setUp(page, testInfo.project.name === 'phone' ? 'טלפון' : 'מחשב');
  await loginViaApi(page, PHYSIO);
  await page.goto(`/locations/department/${department.id}`);
  await page.getByLabel('חיפוש מטופל/ת').fill('ארוכשם');
  const card = page.locator(`[data-patient-card="${patient.displayName}"]`);
  await expectBandReadable(card.locator('[data-chair-band]'), chair.assetCode);
  // The patient's name is a plain title (no link look) and the replacement button is the light one.
  await expect(card.locator('[data-patient-open]')).toHaveCSS('text-decoration-line', 'none');
  await expect(card.locator('[data-main-action="replace"]')).not.toHaveClass(/bg-navy-900/);
  // No drag handle while "כיסאות פנויים" is closed.
  await expect(card.locator('[aria-roledescription="כיסא לגרירה"]')).toHaveCount(0);

  await card.locator('[data-patient-open]').click();
  const windowBand = page.locator('[data-patient-window] [data-chair-band]');
  await expectBandReadable(windowBand, chair.assetCode);
  await page.locator('[data-patient-window]').getByRole('link', { name: /לדף המטופל/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(patient.displayName);
  await expectBandReadable(page.locator('main [data-chair-band]').first(), chair.assetCode);
});

test('the board: "שיוך כיסא" is the only dark main button; drag handles only with "כיסאות פנויים" open', async ({ page, isMobile }) => {
  await loginViaApi(page, PHYSIO);
  await page.goto('/locations');
  await page.getByRole('link', { name: 'אודם', exact: true }).click();
  await expect(page.locator('[data-patient-card]').first()).toBeVisible();
  for (const b of await page.locator('[data-main-action]').all()) {
    const kind = await b.getAttribute('data-main-action');
    if (kind === 'assign') await expect(b).toHaveClass(/bg-navy-900/);
    else await expect(b).not.toHaveClass(/bg-navy-900/);
  }
  const grips = page.locator('[data-patient-card] [aria-roledescription="כיסא לגרירה"]');
  await expect(grips).toHaveCount(0);
  if (isMobile) return;
  await page.locator('[data-free-chairs-toggle]').click();
  await expect(grips.first()).toBeVisible();
});
