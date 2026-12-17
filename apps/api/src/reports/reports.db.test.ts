import type { NestExpressApplication } from '@nestjs/platform-express';
import { formatAssetCode, type DashboardSummary, type ReportExcelFile, type ReportPdfFile, type ReportView } from '@galgalook/shared';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';
import { APP_LOGO_PNG_BASE64 } from './app-logo.ts';
import { reportToHtml } from './report-html.ts';
import { WHEELIT_LOGO_SVG_BASE64 } from './wheelit-logo.ts';

/** Phase 6a: reports. */
const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
let manager: Awaited<ReturnType<typeof loginAs>>;
let board: Awaited<ReturnType<typeof loginAs>>;
let physio: Awaited<ReturnType<typeof loginAs>>;

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

async function login() {
  manager = await loginAs(app, prisma, 'manager', 'physio_manager');
  board = await loginAs(app, prisma, 'board', 'management');
  physio = await loginAs(app, prisma, 'physio', 'physiotherapist');
}

async function report(agent: typeof manager, query: string): Promise<ReportView> {
  const res = await agent.get(`/reports?${query}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as ReportView;
}

const table = (view: ReportView, title: string) => {
  const t = view.tables.find((x) => x.title === title);
  if (!t) throw new Error(`no table ${title}`);
  return t;
};
/** The value of a column in the totals row. */
const total = (view: ReportView, title: string, column: string) => {
  const t = table(view, title);
  return t.totals ? (t.totals[t.columns.findIndex((c) => c.label === column)] as number) : 0;
};

describe('reports – demo data reconciles with the dashboard', () => {
  beforeEach(async () => {
    await clearTestDatabase(prisma, url);
    await seedCatalogs(prisma);
    await seedDemoData(prisma);
    await login();
  });

  it('the current year: "כל כיסאות המוסד" = the dashboard (statuses, departments, storage rooms), never private chairs; every role may see it', async () => {
    const year = new Date().getFullYear();
    const dashboard = (await manager.get('/dashboard')).body as DashboardSummary;
    const view = await report(physio, `kind=inventory&year=${year}&period=year`);
    expect(view.partial).toBe(true);
    expect(total(view, 'לפי דגם ומידה', 'זמין')).toBe(dashboard.byStatus.available);
    expect(total(view, 'לפי דגם ומידה', 'משויך')).toBe(dashboard.byStatus.assigned);
    expect(total(view, 'לפי דגם ומידה', 'בתיקון')).toBe(dashboard.byStatus.in_repair);

    // Per place: a department = its chairs, a storage room = the chairs kept there.
    const byPlace = table(view, 'לפי מקום');
    const placeTotal = (name: string) => (byPlace.rows.find((r) => r[0] === name)?.at(-1) as number | undefined) ?? 0;
    for (const d of dashboard.byDepartment) expect(placeTotal(d.name), d.name).toBe(d.chairs);
    for (const s of dashboard.byStorage) expect(placeTotal(s.name), s.name).toBe(s.chairs);

    // The list has one row per chair, and the totals row adds up.
    expect(table(view, 'רשימת הכיסאות').rows.length).toBe(total(view, 'לפי דגם ומידה', 'סה״כ'));
    expect((await report(board, `kind=inventory&year=${year}&period=year`)).tables.length).toBe(3);
  });

  it('refuses: no login, an unknown report, a bad year, an unknown department', async () => {
    expect((await request(app.getHttpServer()).get('/api/v1/reports?kind=inventory&year=2026&period=q1').set('x-galgalook-client', 'web')).status).toBe(401);
    expect((await manager.get('/reports?kind=patients&year=2026&period=q1')).status).toBe(400);
    expect((await manager.get('/reports?kind=inventory&year=1990&period=q1')).status).toBe(400);
    expect((await manager.get('/reports?kind=inventory&year=2026&period=q5')).status).toBe(400);
    expect((await manager.get('/reports?kind=inventory&year=2026&period=q1&departmentId=00000000-0000-7000-8000-000000000000')).status).toBe(404);
    expect((await manager.get('/reports?kind=inventory&year=2026&period=q1&departmentId=nope')).status).toBe(404);
  });
});

describe('reports – a timeline with known dates (2026)', () => {
  const at = (iso: string) => new Date(iso);
  let ids: { a: string; b: string; c: string; d: string; spir: string; spirLoc: string; storage: string; patientName: string };

  beforeEach(async () => {
    await clearTestDatabase(prisma, url);
    await seedCatalogs(prisma);
    await login();
    const model = await prisma.wheelchairModel.findFirstOrThrow({ where: { name: 'TIS' } });
    const size = await prisma.seatSize.findFirstOrThrow({ where: { widthCm: 45, depthCm: 40 } });
    const spirLoc = await prisma.location.findUniqueOrThrow({ where: { name: 'ספיר' } });
    const storage = await prisma.location.findUniqueOrThrow({ where: { name: 'מחסן מבואה' } });
    const patient = await prisma.patient.create({ data: { firstName: 'דוחפלוני', lastName: 'בדיקתדוח', departmentId: spirLoc.departmentId!, createdAt: at('2026-01-01T08:00:00Z') } });
    const owner = await prisma.patient.create({ data: { firstName: 'בעליםפלוני', lastName: 'בדיקתדוח', departmentId: spirLoc.departmentId!, createdAt: at('2026-01-01T08:00:00Z') } });
    const chair = (data: { acquisitionDate?: string; createdAt: string; retiredAt?: string; reason?: string; ownership?: 'private'; ownerPatientId?: string }) =>
      prisma.wheelchair.create({
        data: {
          modelId: model.id,
          seatSizeId: size.id,
          acquisitionDate: data.acquisitionDate ? at(`${data.acquisitionDate}T00:00:00Z`) : null,
          createdAt: at(data.createdAt),
          storageLocationId: data.retiredAt || data.ownership ? null : storage.id,
          lifecycle: data.retiredAt ? 'retired' : 'active',
          retiredAt: data.retiredAt ? at(data.retiredAt) : null,
          retirementReason: data.reason ?? null,
          ownership: data.ownership ?? 'institution',
          ownerPatientId: data.ownerPatientId ?? null,
        },
      });
    const move = (wheelchairId: string, toLocationId: string, iso: string) => prisma.locationEvent.create({ data: { wheelchairId, toLocationId, at: at(iso) } });

    // A: bought in January → Spir in February → in repair at the end of Q1 → back in storage in May.
    const a = await chair({ acquisitionDate: '2026-01-05', createdAt: '2026-01-10T08:00:00Z' });
    await move(a.id, storage.id, '2026-01-10T08:00:00Z');
    await prisma.assignment.create({ data: { wheelchairId: a.id, patientId: patient.id, startedAt: at('2026-02-01T08:00:00Z'), endedAt: at('2026-05-01T08:00:00Z'), endCondition: 'ready' } });
    await move(a.id, spirLoc.id, '2026-02-01T08:00:00Z');
    await move(a.id, storage.id, '2026-05-01T08:00:00Z');
    await prisma.repair.create({ data: { wheelchairId: a.id, openedAt: at('2026-03-25T08:00:00Z'), closedAt: at('2026-04-10T08:00:00Z') } });
    // A repair cancelled at once never counts.
    await prisma.repair.create({ data: { wheelchairId: a.id, openedAt: at('2026-06-30T08:00:00Z'), closedAt: at('2026-06-30T08:01:00Z'), cancelledAt: at('2026-06-30T08:01:00Z') } });
    // B: bought in February, registered only in July.
    const b = await chair({ acquisitionDate: '2026-02-15', createdAt: '2026-07-05T08:00:00Z' });
    await move(b.id, storage.id, '2026-07-05T08:00:00Z');
    // C: in storage, retired in February.
    const c = await chair({ acquisitionDate: '2025-06-01', createdAt: '2025-06-02T08:00:00Z', retiredAt: '2026-02-20T08:00:00Z', reason: 'שבר במסגרת' });
    await move(c.id, storage.id, '2025-06-02T08:00:00Z');
    // D: a private chair of a patient in Spir.
    const d = await chair({ createdAt: '2026-01-15T08:00:00Z', ownership: 'private', ownerPatientId: owner.id });
    await prisma.assignment.create({ data: { wheelchairId: d.id, patientId: owner.id, startedAt: at('2026-01-15T08:00:00Z') } });
    await move(d.id, spirLoc.id, '2026-01-15T08:00:00Z');

    // A request: opened in January, ordered in February, received in April.
    const requester = await prisma.user.findFirstOrThrow({ where: { role: 'physiotherapist' } });
    await prisma.chairRequest.create({
      data: {
        patientId: patient.id,
        modelId: model.id,
        seatSizeId: size.id,
        requestedById: requester.id,
        createdAt: at('2026-01-20T08:00:00Z'),
        orderedAt: at('2026-02-01T08:00:00Z'),
        status: 'received',
        statusChangedAt: at('2026-04-05T08:00:00Z'),
        statusChangedById: requester.id,
      },
    });
    ids = { a: a.id, b: b.id, c: c.id, d: d.id, spir: spirLoc.departmentId!, spirLoc: spirLoc.id, storage: storage.id, patientName: 'דוחפלוני' };
  });

  const codeOf = async (id: string) => formatAssetCode((await prisma.wheelchair.findUniqueOrThrow({ where: { id } })).assetNumber);

  it('purchases: by acquisition date; with a department only those in it at the end of the period; private chairs never', async () => {
    const q1 = await report(manager, 'kind=purchases&year=2026&period=q1');
    expect(q1).toMatchObject({ title: 'רכישות', partial: false, startDate: '2026-01-01', lastDate: '2026-03-31', department: null });
    expect(table(q1, 'לפי דגם ומידה').rows).toEqual([['TIS', '45X40', 2]]);
    const list = table(q1, 'רשימת הכיסאות').rows;
    expect(list.map((r) => r[0])).toEqual([await codeOf(ids.a), await codeOf(ids.b)]);
    expect(list[0]!.slice(3)).toEqual(['05/01/2026', 'ספיר']);
    expect(list[1]!.slice(3)).toEqual(['15/02/2026', 'לפני הרישום במערכת']);

    const spir = await report(manager, `kind=purchases&year=2026&period=q1&departmentId=${ids.spir}`);
    expect(spir.department).toEqual({ id: ids.spir, name: 'ספיר' });
    expect(table(spir, 'רשימת הכיסאות').rows.map((r) => r[0])).toEqual([await codeOf(ids.a)]);
    // Q2: A is back in storage by the end → not in Spir.
    expect(table(await report(manager, `kind=purchases&year=2026&period=h1&departmentId=${ids.spir}`), 'רשימת הכיסאות').rows).toEqual([]);
    expect(table(await report(manager, 'kind=purchases&year=2026&period=q2'), 'לפי דגם ומידה').rows).toEqual([]);
  });

  it('retired: in the period, with the reason and the last place; by department of that place', async () => {
    const q1 = await report(manager, 'kind=retired&year=2026&period=q1');
    expect(table(q1, 'רשימת הכיסאות').rows).toEqual([[await codeOf(ids.c), 'TIS', '45X40', '20/02/2026', 'שבר במסגרת', 'מחסן מבואה']]);
    expect(total(q1, 'לפי דגם ומידה', 'כמות')).toBe(1);
    expect(table(await report(manager, `kind=retired&year=2026&period=q1&departmentId=${ids.spir}`), 'רשימת הכיסאות').rows).toEqual([]);
    expect(table(await report(manager, 'kind=retired&year=2026&period=q2'), 'רשימת הכיסאות').rows).toEqual([]);
  });

  it('all institution chairs at the end of the period: rebuilt from history (repair > assigned), "לפני הרישום", no private chairs', async () => {
    const q1 = await report(manager, 'kind=inventory&year=2026&period=q1');
    const rows = (v: ReportView) => table(v, 'רשימת הכיסאות').rows.map((r) => [r[0], r[3], r[4]]);
    expect(rows(q1)).toEqual([
      [await codeOf(ids.a), 'בתיקון', 'ספיר'],
      [await codeOf(ids.b), 'לפני הרישום במערכת', ''],
    ]);
    expect(table(q1, 'לפי דגם ומידה').columns.map((c) => c.label)).toEqual(['דגם', 'מידה', 'זמין', 'משויך', 'בתיקון', 'לפני הרישום במערכת', 'סה״כ']);
    expect(table(q1, 'לפי מקום').rows).toEqual([
      ['ספיר', 0, 0, 1, 0, 1],
      ['לפני הרישום במערכת', 0, 0, 0, 1, 1],
    ]);
    // End of Q2: A back in storage, the cancelled repair does not count; B still unregistered.
    expect(rows(await report(manager, 'kind=inventory&year=2026&period=q2'))).toEqual([
      [await codeOf(ids.a), 'זמין', 'מחסן מבואה'],
      [await codeOf(ids.b), 'לפני הרישום במערכת', ''],
    ]);
    // End of Q3: both available; C (retired) never.
    const q3 = await report(manager, 'kind=inventory&year=2026&period=q3');
    expect(rows(q3).map((r) => r[1])).toEqual(['זמין', 'זמין']);
    expect(table(q3, 'לפי דגם ומידה').columns.map((c) => c.label)).not.toContain('לפני הרישום במערכת');
    // Spir only, end of Q1: A; no "לפי מקום" table.
    const spir = await report(manager, `kind=inventory&year=2026&period=q1&departmentId=${ids.spir}`);
    expect(rows(spir)).toEqual([[await codeOf(ids.a), 'בתיקון', 'ספיר']]);
    expect(spir.tables.map((t) => t.title)).toEqual(['לפי דגם ומידה', 'רשימת הכיסאות']);
  });

  it('private chairs: only there, with place and state, never the owner', async () => {
    const view = await report(manager, 'kind=private&year=2026&period=q1');
    expect(table(view, 'רשימת הכיסאות').rows.map((r) => [r[0], r[3], r[4]])).toEqual([[await codeOf(ids.d), 'משויך', 'ספיר']]);
    expect(JSON.stringify(view)).not.toContain('בעליםפלוני');
  });

  it('chair requests per model + size: opened / received / cancelled in the period, open at its end; "הוזמנו" only where old ones exist', async () => {
    const q1 = await report(manager, 'kind=requests&year=2026&period=q1');
    expect(table(q1, 'לפי דגם ומידה').rows).toEqual([['TIS', '45X40', 1, 1, 0, 0, 1]]);
    const q2 = await report(manager, 'kind=requests&year=2026&period=q2');
    expect(table(q2, 'לפי דגם ומידה').rows).toEqual([['TIS', '45X40', 0, 1, 0, 0]]);
    expect(table(await report(manager, 'kind=requests&year=2026&period=q3'), 'לפי דגם ומידה').rows).toEqual([]);
  });

  it('Excel (6b): a right-to-left sheet with the header, the tables and the totals; numbers and dates typed; audited', async () => {
    await prisma.institutionSettings.upsert({ where: { id: 1 }, create: { id: 1, name: 'מוסד לבדיקה', stripColor: '#5f7f6f', departmentColor: '#8b1a1a' }, update: { name: 'מוסד לבדיקה' } });
    const res = await physio.post('/reports/excel', { kind: 'retired', year: 2026, period: 'q1' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const file = res.body as ReportExcelFile;
    expect(file.fileName).toBe('כיסאות שהוצאו משימוש – רבעון 1 (ינואר–מרץ) 2026.xlsx');
    const zip = unzipSync(new Uint8Array(Buffer.from(file.contentBase64, 'base64')));
    const sheet = strFromU8(zip['xl/worksheets/sheet1.xml']!);
    const strings = strFromU8(zip['xl/sharedStrings.xml'] ?? new Uint8Array());
    const text = sheet + strings;
    expect(sheet).toContain('rightToLeft="1"');
    for (const expected of ['מוסד לבדיקה', 'כיסאות שהוצאו משימוש', 'רבעון 1 (ינואר–מרץ) 2026 (01/01/2026 – 31/03/2026)', 'כל המחלקות', 'על ידי physio', 'לפי דגם ומידה', 'סה״כ', await codeOf(ids.c), 'שבר במסגרת']) {
      expect(text, expected).toContain(expected);
    }
    // The count is a number cell, not text.
    expect(sheet).toMatch(/<c r="[A-Z]+\d+"[^>]*><v>1<\/v><\/c>/);
    expect(text).not.toContain('דוחפלוני');

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'report.exported' }, orderBy: { at: 'desc' } });
    expect(audit.after).toMatchObject({ kind: 'retired', year: 2026, period: 'q1', format: 'xlsx', department: null });
  });

  it('printing (6b) is recorded too; a department is named in the audit', async () => {
    expect((await board.post('/reports/printed', { kind: 'inventory', year: 2026, period: 'q1', departmentId: ids.spir })).status).toBe(204);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'report.exported' }, orderBy: { at: 'desc' } });
    expect(audit.after).toMatchObject({ kind: 'inventory', format: 'print', department: 'ספיר' });
    expect((await board.post('/reports/excel', { kind: 'nope', year: 2026, period: 'q1' })).status).toBe(400);
  });

  it('"כולל שמות מטופלים": a "מטופל/ת" column in every chair list (the patient at the end of the period, else "לא משויך"); the view says so; audited even on the screen', async () => {
    const q1 = await report(manager, 'kind=inventory&year=2026&period=q1&includeNames=1');
    expect(q1.includesNames).toBe(true);
    const list = table(q1, 'רשימת הכיסאות');
    expect(list.columns.at(-1)).toEqual({ label: 'מטופל/ת', type: 'text' });
    // A: assigned Feb–May (in repair at the end of Q1, still assigned) → the patient; B: not yet registered.
    expect(list.rows.map((r) => [r[0], r.at(-1)])).toEqual([
      [await codeOf(ids.a), 'בדיקתדוח דוחפלוני'],
      [await codeOf(ids.b), 'לא משויך'],
    ]);
    // The summary tables never name anyone.
    expect(table(q1, 'לפי דגם ומידה').columns.map((c) => c.label)).not.toContain('מטופל/ת');
    // End of Q2: A was returned → "לא משויך".
    expect(table(await report(manager, 'kind=purchases&year=2026&period=h1&includeNames=1'), 'רשימת הכיסאות').rows.map((r) => r.at(-1))).toEqual(['לא משויך', 'לא משויך']);
    // Requests have no chair list → nothing added.
    expect(table(await report(manager, 'kind=requests&year=2026&period=q1&includeNames=1'), 'לפי דגם ומידה').columns.map((c) => c.label)).not.toContain('מטופל/ת');

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'report.viewed_with_names' }, orderBy: { at: 'desc' } });
    expect(audit.after).toMatchObject({ kind: 'requests', format: 'screen', includesNames: true });
    // Without the option: no column, no audit for showing it.
    const before = await prisma.auditLog.count({ where: { action: 'report.viewed_with_names' } });
    const plain = await report(manager, 'kind=inventory&year=2026&period=q1');
    expect(plain.includesNames).toBe(false);
    expect(table(plain, 'רשימת הכיסאות').columns.map((c) => c.label)).not.toContain('מטופל/ת');
    expect(await prisma.auditLog.count({ where: { action: 'report.viewed_with_names' } })).toBe(before);
  });

  it('Excel with names: the warning line, both logos (institution + Wheelit), audited with includesNames', async () => {
    // A 1 × 1 PNG as the institution logo.
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await prisma.institutionSettings.upsert({
      where: { id: 1 },
      create: { id: 1, name: 'מוסד לבדיקה', stripColor: '#5f7f6f', departmentColor: '#8b1a1a', logo: png, logoMime: 'image/png' },
      update: { name: 'מוסד לבדיקה', logo: png, logoMime: 'image/png' },
    });
    const res = await manager.post('/reports/excel', { kind: 'inventory', year: 2026, period: 'q1', includeNames: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const zip = unzipSync(new Uint8Array(Buffer.from((res.body as ReportExcelFile).contentBase64, 'base64')));
    const text = strFromU8(zip['xl/worksheets/sheet1.xml']!) + strFromU8(zip['xl/sharedStrings.xml'] ?? new Uint8Array());
    for (const expected of ['מכיל פרטים מזהים – לשימוש פנימי בלבד', 'מוסד לבדיקה', 'מטופל/ת', 'בדיקתדוח דוחפלוני']) expect(text, expected).toContain(expected);
    const media = Object.keys(zip).filter((f) => f.startsWith('xl/media/'));
    expect(media).toHaveLength(2);
    // The Wheelit logo is the brand PNG itself (icon + word, 2026-12-15) – no separate name text.
    expect(media.some((f) => Buffer.from(zip[f]!).toString('base64') === APP_LOGO_PNG_BASE64)).toBe(true);
    // The report's name and details are merged across the table width and centered.
    const sheetXml = strFromU8(zip['xl/worksheets/sheet1.xml']!);
    expect((sheetXml.match(/<mergeCell /g) ?? []).length).toBeGreaterThanOrEqual(5);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'report.exported' }, orderBy: { at: 'desc' } });
    expect(audit.after).toMatchObject({ format: 'xlsx', includesNames: true });
  });

  it('PDF (user 2026-12-09): a real A4 PDF made on the server, audited; with names it is marked too', async () => {
    const res = await physio.post('/reports/pdf', { kind: 'inventory', year: 2026, period: 'q1', includeNames: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const file = res.body as ReportPdfFile;
    expect(file.fileName).toBe('כל כיסאות המוסד בסוף התקופה – רבעון 1 (ינואר–מרץ) 2026.pdf');
    const pdf = Buffer.from(file.contentBase64, 'base64').toString('latin1');
    expect(pdf.startsWith('%PDF-')).toBe(true);
    const boxes = [...pdf.matchAll(/\/MediaBox \[([^\]]*)\]/g)].map((m) => m[1]!.split(' ').slice(2).map((n) => Math.round(Number(n))).join('x'));
    expect(boxes.length).toBeGreaterThan(0);
    expect(new Set(boxes)).toEqual(new Set(['595x842']));
    // The Wheelit logo (2026-12-15) is the brand SVG – drawn as vector shapes in the file, not a picture:
    // the page that prints it gets exactly the brand file (the institution has no logo here).
    const view = (await physio.get('/reports?kind=inventory&year=2026&period=q1')).body as ReportView;
    const html = reportToHtml(view, { name: null, logo: null });
    expect(html).toContain(`data:image/svg+xml;base64,${WHEELIT_LOGO_SVG_BASE64}`);
    expect(html).toContain('alt="Wheelit"');
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'report.exported' }, orderBy: { at: 'desc' } });
    expect(audit.after).toMatchObject({ kind: 'inventory', format: 'pdf', includesNames: true });
  }, 60_000);

  it('never a patient name, in any report', async () => {
    for (const kind of ['purchases', 'retired', 'inventory', 'private', 'requests']) {
      for (const period of ['q1', 'year']) {
        const body = JSON.stringify(await report(manager, `kind=${kind}&year=2026&period=${period}`));
        expect(body).not.toContain(ids.patientName);
        expect(body).not.toContain('בדיקתדוח');
      }
    }
  });
});
