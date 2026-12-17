import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NotificationsResponse, PhysioRequestStats, PhysioRequestView } from '@galgalook/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, loginAs } from '../../test/app.ts';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../seed/seed.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
let app: NestExpressApplication;
type Agent = Awaited<ReturnType<typeof loginAs>>;
let board: Agent;
let manager: Agent;
let starred: Agent;
let other: Agent;
let patient: { id: string; departmentId: string };

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  await seedDemoData(prisma);
  board = await loginAs(app, prisma, 'הנהלה שולחת', 'management');
  manager = await loginAs(app, prisma, 'מנהלת פיזיו', 'physio_manager');
  starred = await loginAs(app, prisma, 'פיזיו עם כוכב', 'physiotherapist');
  other = await loginAs(app, prisma, 'פיזיו בלי כוכב', 'physiotherapist');
  const p = await prisma.patient.findFirstOrThrow({ where: { active: true }, orderBy: { lastName: 'asc' } });
  patient = { id: p.id, departmentId: p.departmentId };
  await prisma.userDepartment.create({ data: { userId: starred.user.id, departmentId: p.departmentId } });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const send = (content = 'הבת מבקשת לבדוק את משענת הרגליים') => board.post('/physio-requests', { patientId: patient.id, source: 'family', content });
const bell = async (agent: Agent) => (await agent.get('/notifications')).body as NotificationsResponse;

describe('"פניות לפיזיותרפיה" (2026-12-14)', () => {
  it('management sends; the physio manager and the physiotherapist who starred the department get it in the bell – nobody else', async () => {
    const res = await send();
    expect(res.status).toBe(201);
    const r = res.body as PhysioRequestView;
    expect(r).toMatchObject({ status: 'requested', source: 'family', createdBy: { fullName: 'הנהלה שולחת' }, patient: { id: patient.id } });
    for (const agent of [manager, starred]) {
      const notice = (await bell(agent)).items.find((n) => n.kind === 'physio_request_new');
      expect(notice?.physioRequest?.id).toBe(r.id);
      expect(notice?.subject?.fullName).toBe('הנהלה שולחת');
    }
    expect((await bell(other)).items.some((n) => n.kind === 'physio_request_new')).toBe(false);
    expect((await bell(board)).items.some((n) => n.kind === 'physio_request_new')).toBe(false);
  });

  it('nobody starred the department → only the physio manager', async () => {
    await prisma.userDepartment.deleteMany({ where: { userId: starred.user.id } });
    await send();
    expect((await bell(manager)).items.filter((n) => n.kind === 'physio_request_new')).toHaveLength(1);
    expect((await bell(starred)).items.filter((n) => n.kind === 'physio_request_new')).toHaveLength(0);
  });

  it('who may do what: only management sends; only physiotherapy moves the steps', async () => {
    expect((await manager.post('/physio-requests', { patientId: patient.id, source: 'family', content: 'x' })).status).toBe(403);
    expect((await starred.post('/physio-requests', { patientId: patient.id, source: 'family', content: 'x' })).status).toBe(403);
    const r = (await send()).body as PhysioRequestView;
    expect((await board.post(`/physio-requests/${r.id}/status`, { status: 'in_progress' })).status).toBe(403);
    // Validation in Hebrew.
    const empty = await board.post('/physio-requests', { patientId: patient.id, source: 'family', content: '   ' });
    expect(empty.status).toBe(400);
    expect(JSON.stringify(empty.body)).toContain('יש לכתוב את תוכן הבקשה');
  });

  it('steps: "בקשה" → "בטיפול" → "טופל" with a note; the sender is told of each; no way back', async () => {
    const r = (await send()).body as PhysioRequestView;
    const taken = await starred.post(`/physio-requests/${r.id}/status`, { status: 'in_progress' });
    expect(taken.status).toBe(200);
    expect(taken.body).toMatchObject({ status: 'in_progress', takenBy: 'פיזיו עם כוכב' });
    expect((await starred.post(`/physio-requests/${r.id}/status`, { status: 'in_progress' })).status).toBe(409);
    const done = await manager.post(`/physio-requests/${r.id}/status`, { status: 'done', note: 'הוחלפה המשענת' });
    expect(done.body).toMatchObject({ status: 'done', doneBy: 'מנהלת פיזיו', doneNote: 'הוחלפה המשענת', takenBy: 'פיזיו עם כוכב' });
    expect((await manager.post(`/physio-requests/${r.id}/status`, { status: 'done' })).status).toBe(409);

    // One request = one notice (2026-12-15): the two unread steps show as one, with the last step.
    const boardBell = await bell(board);
    const notices = boardBell.items.filter((n) => n.kind === 'physio_request_status');
    expect(notices.map((n) => n.physioRequestStatus)).toEqual(['done']);
    expect(notices[0]?.physioRequest?.doneNote).toBe('הוחלפה המשענת');
    expect(boardBell.unread).toBe(1);
    // Reading it reads both steps.
    await board.post(`/notifications/${notices[0]!.id}/read`, {});
    expect(await prisma.notification.count({ where: { userId: board.user.id, kind: 'physio_request_status', readAt: null } })).toBe(0);
    expect((await bell(board)).items.some((n) => n.kind === 'physio_request_status')).toBe(false);
    // Once handled, the "new request" notice leaves the physiotherapy bells.
    expect((await bell(manager)).items.some((n) => n.kind === 'physio_request_new')).toBe(false);
    expect(await prisma.auditLog.count({ where: { action: 'physio_request.status_changed' } })).toBe(2);
    // The audit never holds the text (it may name people).
    const audit = await prisma.auditLog.findMany({ where: { entityType: 'physio_request' } });
    expect(JSON.stringify(audit)).not.toContain('משענת');
  });

  it('"טופל" straight from "בקשה": "בטיפול" is recorded at the same moment', async () => {
    const r = (await send()).body as PhysioRequestView;
    const done = (await starred.post(`/physio-requests/${r.id}/status`, { status: 'done' })).body as PhysioRequestView;
    expect(done.status).toBe('done');
    expect(done.takenAt).toBe(done.doneAt);
    expect(done.doneNote).toBeNull();
  });

  it('who sees what: a physiotherapist – only starred departments; open = oldest first; "רק שלי"; a patient\'s history', async () => {
    const first = (await send('ראשונה')).body as PhysioRequestView;
    const second = (await send('שנייה')).body as PhysioRequestView;
    await prisma.physioRequest.update({ where: { id: first.id }, data: { createdAt: new Date(Date.now() - 5 * 86_400_000) } });
    expect(((await starred.get('/physio-requests?tab=open')).body as PhysioRequestView[]).map((r) => r.id)).toEqual([first.id, second.id]);
    expect((await other.get('/physio-requests?tab=open')).body).toEqual([]);
    expect(((await board.get('/physio-requests?tab=open')).body as PhysioRequestView[]).length).toBe(2);
    expect(((await manager.get('/physio-requests?tab=open')).body as PhysioRequestView[]).length).toBe(2);
    // A physiotherapist who cannot see it cannot move it either.
    expect((await other.post(`/physio-requests/${first.id}/status`, { status: 'in_progress' })).status).toBe(404);

    const board2 = await loginAs(app, prisma, 'הנהלה אחרת', 'management');
    await board2.post('/physio-requests', { patientId: patient.id, source: 'private_caregiver', content: 'אחרת' });
    expect(((await board.get('/physio-requests?tab=open&mine=1')).body as PhysioRequestView[]).length).toBe(2);
    expect(((await board.get('/physio-requests?tab=open')).body as PhysioRequestView[]).length).toBe(3);

    // One request ("חלון הפנייה"): the same visibility as the list.
    expect(((await board.get(`/physio-requests/${first.id}`)).body as PhysioRequestView).content).toBe('ראשונה');
    expect((await starred.get(`/physio-requests/${first.id}`)).status).toBe(200);
    expect((await other.get(`/physio-requests/${first.id}`)).status).toBe(404);
    expect((await board.get('/physio-requests/not-an-id')).status).toBe(404);

    await starred.post(`/physio-requests/${first.id}/status`, { status: 'done' });
    expect(((await board.get('/physio-requests?tab=done')).body as PhysioRequestView[]).map((r) => r.id)).toEqual([first.id]);
    const history = (await board.get(`/physio-requests?tab=all&patientId=${patient.id}`)).body as PhysioRequestView[];
    expect(history).toHaveLength(3);
  });

  it('statistics of a period: handled, the average time, by department and by who asked', async () => {
    const a = (await send()).body as PhysioRequestView;
    const b = (await board.post('/physio-requests', { patientId: patient.id, source: 'private_caregiver', content: 'ב' })).body as PhysioRequestView;
    await starred.post(`/physio-requests/${a.id}/status`, { status: 'done' });
    await starred.post(`/physio-requests/${b.id}/status`, { status: 'done' });
    // Sent 10 and 20 hours before they were handled.
    const now = Date.now();
    await prisma.physioRequest.update({ where: { id: a.id }, data: { createdAt: new Date(now - 10 * 3_600_000), takenAt: new Date(now), doneAt: new Date(now) } });
    await prisma.physioRequest.update({ where: { id: b.id }, data: { createdAt: new Date(now - 20 * 3_600_000), takenAt: new Date(now), doneAt: new Date(now) } });
    const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Jerusalem', year: 'numeric' }).format(new Date()));
    const stats = (await manager.get(`/physio-requests/stats?year=${year}&period=year`)).body as PhysioRequestStats;
    expect(stats.handled).toBe(2);
    expect(stats.averageHours).toBeCloseTo(15, 0);
    expect(stats.byDepartment).toHaveLength(1);
    expect(stats.bySource.map((s) => [s.label, s.handled])).toEqual([
      ['בן/בת משפחה', 1],
      ['מטפל/ת פרטי/ת', 1],
    ]);
    expect((await manager.get(`/physio-requests/stats?year=${year}&period=nope`)).status).toBe(400);
  });

  it('the "פניות לפיזיותרפיה" report: the same numbers and charts, a list of the handled requests; never the text; a patient name only with "כולל שמות מטופלים"', async () => {
    const a = (await send('סוד שלא יופיע בדוח')).body as PhysioRequestView;
    await starred.post(`/physio-requests/${a.id}/status`, { status: 'done', note: 'הערה שלא תופיע' });
    const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Jerusalem', year: 'numeric' }).format(new Date()));
    const p = await prisma.patient.findUniqueOrThrow({ where: { id: patient.id } });
    const plain = await manager.get(`/reports?kind=physio_requests&year=${year}&period=year`);
    expect(plain.status).toBe(200);
    expect(JSON.stringify(plain.body)).not.toContain(p.lastName ?? '@@');
    // The charts (2026-12-15): handled by department, by who asked (with the share), the average time.
    const charts = plain.body.charts as Array<{ title: string; rows: Array<{ label: string; value: number; text: string }> }>;
    expect(charts.map((c) => c.title)).toEqual(['טופלו לפי מחלקה', 'לפי מי פנה', 'זמן טיפול ממוצע לפי מחלקה']);
    expect(charts[1]!.rows).toEqual([
      { label: 'בן/בת משפחה', value: 1, text: '1 (100%)' },
      { label: 'מטפל/ת פרטי/ת', value: 0, text: '0 (0%)' },
    ]);
    const res = await manager.get(`/reports?kind=physio_requests&year=${year}&period=year&includeNames=1`);
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('פניות לפיזיותרפיה');
    const tables = res.body.tables as Array<{ title: string; columns: Array<{ label: string }>; rows: unknown[][] }>;
    expect(tables.map((t) => t.title)).toEqual(['סיכום', 'לפי מחלקה', 'לפי מי פנה', 'הפניות שטופלו בתקופה']);
    // With "כולל שמות מטופלים": the list has the patient (last column); without – no such column.
    expect(tables[3]!.columns.at(-1)!.label).toBe('מטופל/ת');
    expect(tables[3]!.rows).toHaveLength(1);
    expect(tables[3]!.rows[0]!.at(-1)).toContain(p.lastName ?? '@@');
    expect((plain.body.tables as typeof tables)[3]!.columns.map((c) => c.label)).not.toContain('מטופל/ת');
    expect(tables[0]!.rows[0]!.slice(0, 2)).toEqual([1, 1]);
    expect(tables[2]!.rows).toEqual([
      ['בן/בת משפחה', 1, 'פחות מיום'],
      ['מטפל/ת פרטי/ת', 0, '–'],
    ]);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('סוד שלא יופיע');
    expect(text).not.toContain('הערה שלא תופיע');
    // Excel works for it too.
    expect((await manager.post('/reports/excel', { kind: 'physio_requests', year, period: 'year' })).status).toBe(200);
    // The PDF draws the charts.
    const pdf = await manager.post('/reports/pdf', { kind: 'physio_requests', year, period: 'year' });
    expect(pdf.status).toBe(200);
  });

  it('the rules are also in SQL: a "טופל" request without who handled it is refused', async () => {
    const r = (await send()).body as PhysioRequestView;
    await expect(prisma.physioRequest.update({ where: { id: r.id }, data: { status: 'done' } })).rejects.toThrow();
  });
});
