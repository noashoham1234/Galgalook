import {
  compareSeatSizes,
  durationText,
  type PhysioRequestStatsRow,
  physioRequestCharts,
  PHYSIO_REQUEST_SOURCE_LABELS,
  formatAssetCode,
  formatPatientName,
  parseChairCodeQuery,
  REPORT_NOT_ASSIGNED,
  REPORT_PATIENT_COLUMN,
  formatReportDate,
  formatSeatSize,
  jerusalemDayStart,
  periodLabel,
  periodRange,
  REPORT_LABELS,
  REPORT_MESSAGES,
  REPORT_STATE_LABELS,
  type ReportCell,
  type ReportChart,
  type ReportChairState,
  type ReportColumn,
  type ReportQuery,
  type ReportTable,
  type ReportView,
} from '@galgalook/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.ts';
import { physioRequestStatsForRange } from '../physio-requests/physio-request-stats.ts';
import { isUuid } from '../common/uuid.ts';

/**
 * Builds the reports (Phase 6a). Decorator-free (also used by the export of 6b).
 *
 * "The end of the period" (reports 1, 3, 4, 5) is the moment T = the start of the day after the
 * period, or now while the period has not ended. The state of a chair at T is rebuilt from its
 * history, never from today's fields:
 * - place = the destination of its last move before T (every flow writes a move: received,
 *   assigned, returned, storage → storage, a patient moving department);
 * - in repair = a repair opened before T and not closed by T (cancelled ones never count);
 * - assigned = an assignment started before T and not ended by T;
 * - retired = retired before T.
 * A chair registered only after T, but bought before it, is "לפני הרישום במערכת" (no place).
 * Model, size and ownership are today's (they have no history). Private chairs appear only in
 * the private-chairs report (user decision 2026-12-08). No patient detail is ever returned.
 */

type Db = Pick<PrismaClient, 'wheelchair' | 'location' | 'assignment' | 'repair' | 'chairRequest' | 'physioRequest' | 'department' | 'wheelchairModel' | 'seatSize' | 'user' | '$queryRaw'>;

export class ReportDepartmentNotFound extends Error {
  constructor() {
    super(REPORT_MESSAGES.departmentNotFound);
  }
}

interface ChairAtT {
  id: string;
  assetNumber: number;
  modelId: string;
  modelName: string;
  modelOrder: number;
  seatSizeId: string;
  sizeLabel: string;
  size: { widthCm: number; depthCm: number };
  ownership: 'institution' | 'private';
  acquisitionDate: string | null;
  createdAt: Date;
  retiredAt: Date | null;
  retirementReason: string | null;
}

const isoDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const num = (label: string): ReportColumn => ({ label, type: 'number' });
const text = (label: string): ReportColumn => ({ label, type: 'text' });

/** Rows grouped by model + size, in catalog order (model order, then the size). */
function byModelAndSize<T extends Pick<ChairAtT, 'modelId' | 'modelName' | 'modelOrder' | 'seatSizeId' | 'sizeLabel' | 'size'>>(items: T[]) {
  const groups = new Map<string, { first: T; items: T[] }>();
  for (const item of items) {
    const key = `${item.modelId}|${item.seatSizeId}`;
    const g = groups.get(key);
    if (g) g.items.push(item);
    else groups.set(key, { first: item, items: [item] });
  }
  return [...groups.values()].sort((a, b) => a.first.modelOrder - b.first.modelOrder || compareSeatSizes(a.first.size, b.first.size));
}

const sum = (rows: ReportCell[][], index: number) => rows.reduce((s, r) => s + (typeof r[index] === 'number' ? (r[index] as number) : 0), 0);

/** A "סה״כ" row: the label, then the sum of every number column. */
function totalsOf(columns: ReportColumn[], rows: ReportCell[][]): ReportCell[] {
  return columns.map((c, i) => (i === 0 ? 'סה״כ' : c.type === 'number' ? sum(rows, i) : ''));
}

const chairOrder = (a: ChairAtT, b: ChairAtT) => a.assetNumber - b.assetNumber;

export async function buildReport(db: Db, query: ReportQuery, producedById: string, now = new Date()): Promise<ReportView> {
  const range = periodRange(query.year, query.period);
  const startAt = jerusalemDayStart(range.start);
  const endAt = jerusalemDayStart(range.end);
  const partial = endAt.getTime() > now.getTime();
  const asOf = partial ? now : endAt;

  let department: { id: string; name: string; locationId: string } | null = null;
  if (query.departmentId) {
    const loc = isUuid(query.departmentId)
      ? await db.location.findFirst({ where: { departmentId: query.departmentId, type: 'department' }, select: { id: true, name: true, departmentId: true } })
      : null;
    if (!loc) throw new ReportDepartmentNotFound();
    department = { id: query.departmentId, name: loc.name, locationId: loc.id };
  }

  const producer = await db.user.findUnique({ where: { id: producedById }, select: { fullName: true } });
  const ctx: Ctx = { db, startAt, endAt, asOf, range, department, includeNames: query.includeNames };
  const built = await BUILDERS[query.kind](ctx);
  if (query.includeNames) await addPatientColumn(db, asOf, built.tables);

  return {
    kind: query.kind,
    title: REPORT_LABELS[query.kind],
    year: query.year,
    period: query.period,
    periodLabel: periodLabel(query.year, query.period),
    startDate: range.start,
    lastDate: range.lastDay,
    asOf: asOf.toISOString(),
    partial,
    department: department ? { id: department.id, name: department.name } : null,
    includesNames: query.includeNames,
    producedAt: now.toISOString(),
    producedBy: producer?.fullName ?? '',
    tables: built.tables,
    charts: built.charts ?? [],
    notes: built.notes,
  };
}

/**
 * "כולל שמות מטופלים" (user, 2026-12-09): every chair list ("רשימת הכיסאות" – its first column is
 * the chair code) gets a last column with the patient the chair is assigned to at the end of the
 * period, or "לא משויך". Only when asked; the summary tables never name anyone.
 */
async function addPatientColumn(db: Db, at: Date, tables: ReportTable[]) {
  const lists = tables.filter((t) => t.columns[0]?.type === 'code');
  const numbers = lists.flatMap((t) => t.rows.map((r) => parseChairCodeQuery(String(r[0]))).filter((n): n is number => n !== null));
  const assigned = numbers.length
    ? await db.assignment.findMany({
        where: { wheelchair: { assetNumber: { in: numbers } }, startedAt: { lt: at }, OR: [{ endedAt: null }, { endedAt: { gte: at } }] },
        select: {
          wheelchair: { select: { assetNumber: true } },
          patient: { select: { firstName: true, lastName: true, firstNameEn: true, lastNameEn: true } },
        },
      })
    : [];
  const names = new Map(assigned.map((a) => [a.wheelchair.assetNumber, formatPatientName(a.patient)]));
  for (const table of lists) {
    table.columns = [...table.columns, text(REPORT_PATIENT_COLUMN)];
    table.rows = table.rows.map((r) => {
      const n = parseChairCodeQuery(String(r[0]));
      return [...r, (n !== null && names.get(n)) || REPORT_NOT_ASSIGNED];
    });
  }
}

interface Ctx {
  db: Db;
  startAt: Date;
  endAt: Date;
  /** End of the period, or now while it runs. */
  asOf: Date;
  range: { start: string; end: string; lastDay: string };
  department: { id: string; name: string; locationId: string } | null;
  /** "כולל שמות מטופלים" was chosen. */
  includeNames: boolean;
}

type Built = { tables: ReportTable[]; notes: string[]; charts?: ReportChart[] };

const BUILDERS: Record<ReportQuery['kind'], (ctx: Ctx) => Promise<Built>> = {
  purchases,
  retired,
  inventory: (ctx) => snapshotReport(ctx, 'institution'),
  private: (ctx) => snapshotReport(ctx, 'private'),
  requests,
  physio_requests: physioRequestsReport,
};

async function loadChairs(db: Db, where: Prisma.WheelchairWhereInput): Promise<ChairAtT[]> {
  const rows = await db.wheelchair.findMany({
    where,
    select: {
      id: true,
      assetNumber: true,
      modelId: true,
      model: { select: { name: true, sortOrder: true } },
      seatSizeId: true,
      seatSize: { select: { widthCm: true, depthCm: true } },
      ownership: true,
      acquisitionDate: true,
      createdAt: true,
      retiredAt: true,
      retirementReason: true,
    },
  });
  return rows.map((r) => ({
    id: r.id,
    assetNumber: r.assetNumber,
    modelId: r.modelId,
    modelName: r.model.name,
    modelOrder: r.model.sortOrder,
    seatSizeId: r.seatSizeId,
    sizeLabel: formatSeatSize(r.seatSize),
    size: r.seatSize,
    ownership: r.ownership,
    acquisitionDate: isoDate(r.acquisitionDate),
    createdAt: r.createdAt,
    retiredAt: r.retiredAt,
    retirementReason: r.retirementReason,
  }));
}

/** Place (location id) of each chair just before `at`: the destination of its last move before that moment. */
async function placesBefore(db: Db, at: Date, chairIds: string[]): Promise<Map<string, string>> {
  if (chairIds.length === 0) return new Map();
  const rows = await db.$queryRaw<Array<{ wheelchair_id: string; to_location_id: string }>>`
    SELECT DISTINCT ON (wheelchair_id) wheelchair_id, to_location_id
    FROM location_events
    WHERE at < ${at} AND wheelchair_id = ANY(${chairIds}::uuid[])
    ORDER BY wheelchair_id, at DESC, id DESC`;
  return new Map(rows.map((r) => [r.wheelchair_id, r.to_location_id]));
}

/** The place of every chair before its own moment (retirement). */
async function placesBeforeEach(db: Db, items: Array<{ id: string; at: Date }>): Promise<Map<string, string>> {
  if (items.length === 0) return new Map();
  const rows = await db.$queryRaw<Array<{ wheelchair_id: string; to_location_id: string }>>`
    SELECT DISTINCT ON (e.wheelchair_id) e.wheelchair_id, e.to_location_id
    FROM location_events e
    JOIN unnest(${items.map((i) => i.id)}::uuid[], ${items.map((i) => i.at)}::timestamptz[]) AS t(id, at) ON t.id = e.wheelchair_id
    WHERE e.at <= t.at
    ORDER BY e.wheelchair_id, e.at DESC, e.id DESC`;
  return new Map(rows.map((r) => [r.wheelchair_id, r.to_location_id]));
}

async function locationNames(db: Db): Promise<Map<string, { name: string; type: string; order: number; departmentId: string | null }>> {
  const rows = await db.location.findMany({ select: { id: true, name: true, type: true, sortOrder: true, departmentId: true } });
  return new Map(rows.map((l) => [l.id, { name: l.name, type: l.type, order: l.sortOrder, departmentId: l.departmentId }]));
}

/** Each chair's state at `at` (not retired chairs only). */
async function statesAt(db: Db, at: Date, chairs: ChairAtT[]): Promise<Map<string, ReportChairState>> {
  const ids = chairs.map((c) => c.id);
  const [assigned, repairs] = await Promise.all([
    db.assignment.findMany({
      where: { wheelchairId: { in: ids }, startedAt: { lt: at }, OR: [{ endedAt: null }, { endedAt: { gte: at } }] },
      select: { wheelchairId: true },
    }),
    db.repair.findMany({
      where: { wheelchairId: { in: ids }, cancelledAt: null, openedAt: { lt: at }, OR: [{ closedAt: null }, { closedAt: { gte: at } }] },
      select: { wheelchairId: true },
    }),
  ]);
  const assignedIds = new Set(assigned.map((a) => a.wheelchairId));
  const repairIds = new Set(repairs.map((r) => r.wheelchairId));
  const states = new Map<string, ReportChairState>();
  for (const c of chairs) {
    states.set(c.id, c.createdAt >= at ? 'unregistered' : repairIds.has(c.id) ? 'in_repair' : assignedIds.has(c.id) ? 'assigned' : 'available');
  }
  return states;
}

const notRetiredBy = (at: Date) => ({ OR: [{ retiredAt: null }, { retiredAt: { gte: at } }] });

// ---------- 1. Purchases ----------

async function purchases(ctx: Ctx): Promise<Built> {
  const { db, asOf, range, department } = ctx;
  let chairs = await loadChairs(db, {
    ownership: 'institution',
    acquisitionDate: { gte: new Date(`${range.start}T00:00:00Z`), lt: new Date(`${range.end}T00:00:00Z`) },
  });
  const places = await placesBefore(db, asOf, chairs.map((c) => c.id));
  const names = await locationNames(db);
  if (department) chairs = chairs.filter((c) => !(c.retiredAt && c.retiredAt < asOf) && places.get(c.id) === department.locationId);
  chairs.sort(chairOrder);

  const summaryColumns = [text('דגם'), text('מידה'), num('כמות')];
  const summaryRows = byModelAndSize(chairs).map((g) => [g.first.modelName, g.first.sizeLabel, g.items.length]);
  const listColumns: ReportColumn[] = [{ label: 'קוד כיסא', type: 'code' }, text('דגם'), text('מידה'), { label: 'תאריך רכישה', type: 'date' }, text('מקום בסוף התקופה')];
  const listRows = chairs.map((c) => [
    formatAssetCode(c.assetNumber),
    c.modelName,
    c.sizeLabel,
    formatReportDate(c.acquisitionDate!),
    c.retiredAt && c.retiredAt < asOf ? 'הוצא משימוש' : c.createdAt >= asOf ? REPORT_STATE_LABELS.unregistered : (names.get(places.get(c.id) ?? '')?.name ?? 'לא ידוע'),
  ]);

  const notes: string[] = [];
  const undated = await db.wheelchair.count({ where: { ownership: 'institution', acquisitionDate: null } });
  if (undated) notes.push(undated === 1 ? 'כיסא אחד בלי תאריך רכישה לא נכלל בדוח.' : `${undated} כיסאות בלי תאריך רכישה לא נכללו בדוח.`);
  if (department) notes.push(`רק כיסאות שנמצאים במחלקת ${department.name} בסוף התקופה.`);

  return {
    tables: [
      { title: 'לפי דגם ומידה', columns: summaryColumns, rows: summaryRows, totals: summaryRows.length ? totalsOf(summaryColumns, summaryRows) : null, emptyText: 'לא נרכשו כיסאות בתקופה הזו.' },
      { title: 'רשימת הכיסאות', columns: listColumns, rows: listRows, emptyText: 'אין כיסאות להצגה.' },
    ],
    notes,
  };
}

// ---------- 2. Retired ----------

async function retired(ctx: Ctx): Promise<Built> {
  const { db, startAt, endAt, department } = ctx;
  let chairs = await loadChairs(db, { ownership: 'institution', retiredAt: { gte: startAt, lt: endAt } });
  const places = await placesBeforeEach(db, chairs.map((c) => ({ id: c.id, at: c.retiredAt! })));
  const names = await locationNames(db);
  if (department) chairs = chairs.filter((c) => places.get(c.id) === department.locationId);
  chairs.sort((a, b) => a.retiredAt!.getTime() - b.retiredAt!.getTime() || chairOrder(a, b));

  const summaryColumns = [text('דגם'), text('מידה'), num('כמות')];
  const summaryRows = byModelAndSize(chairs).map((g) => [g.first.modelName, g.first.sizeLabel, g.items.length]);
  const listColumns: ReportColumn[] = [
    { label: 'קוד כיסא', type: 'code' },
    text('דגם'),
    text('מידה'),
    { label: 'תאריך', type: 'date' },
    text('סיבה'),
    text('מקום אחרון'),
  ];
  const listRows = chairs.map((c) => [
    formatAssetCode(c.assetNumber),
    c.modelName,
    c.sizeLabel,
    formatReportDate(c.retiredAt!),
    c.retirementReason ?? '',
    names.get(places.get(c.id) ?? '')?.name ?? 'לא ידוע',
  ]);
  return {
    tables: [
      { title: 'לפי דגם ומידה', columns: summaryColumns, rows: summaryRows, totals: summaryRows.length ? totalsOf(summaryColumns, summaryRows) : null, emptyText: 'לא הוצאו כיסאות משימוש בתקופה הזו.' },
      { title: 'רשימת הכיסאות', columns: listColumns, rows: listRows, emptyText: 'אין כיסאות להצגה.' },
    ],
    notes: department ? [`רק כיסאות שהיו במחלקת ${department.name} כשהוצאו משימוש.`] : [],
  };
}

// ---------- 3. All institution chairs / 4. Private chairs – at the end of the period ----------

async function snapshotReport(ctx: Ctx, ownership: 'institution' | 'private'): Promise<Built> {
  const { db, asOf, department } = ctx;
  // Chairs that existed at the end of the period: registered before it, or bought before it (then
  // "לפני הרישום במערכת"), and not retired by then.
  let chairs = (await loadChairs(db, { ownership, ...notRetiredBy(asOf) })).filter(
    (c) => c.createdAt < asOf || (c.acquisitionDate !== null && jerusalemDayStart(c.acquisitionDate) < asOf),
  );
  const [places, names, states] = await Promise.all([placesBefore(db, asOf, chairs.map((c) => c.id)), locationNames(db), statesAt(db, asOf, chairs)]);
  if (department) chairs = chairs.filter((c) => states.get(c.id) !== 'unregistered' && places.get(c.id) === department.locationId);
  chairs.sort(chairOrder);

  const states3: ReportChairState[] = ['available', 'assigned', 'in_repair'];
  const hasUnregistered = chairs.some((c) => states.get(c.id) === 'unregistered');
  const shown = hasUnregistered ? [...states3, 'unregistered' as const] : states3;
  const stateColumns = shown.map((s) => num(REPORT_STATE_LABELS[s]));

  const countRow = (items: ChairAtT[]) => [...shown.map((s) => items.filter((c) => states.get(c.id) === s).length), items.length];

  const modelColumns = [text('דגם'), text('מידה'), ...stateColumns, num('סה״כ')];
  const modelRows = byModelAndSize(chairs).map((g) => [g.first.modelName, g.first.sizeLabel, ...countRow(g.items)]);

  // By place: departments first, then storage rooms, each in their catalog order.
  const placeGroups = new Map<string, ChairAtT[]>();
  for (const c of chairs) {
    const key = states.get(c.id) === 'unregistered' ? '' : (places.get(c.id) ?? '?');
    placeGroups.set(key, [...(placeGroups.get(key) ?? []), c]);
  }
  const placeName = (key: string) => (key === '' ? REPORT_STATE_LABELS.unregistered : (names.get(key)?.name ?? 'לא ידוע'));
  const placeRank = (key: string) => {
    const l = names.get(key);
    return l ? (l.type === 'department' ? 0 : 1) * 10_000 + l.order : 99_999;
  };
  const placeColumns = [text('מקום'), ...stateColumns, num('סה״כ')];
  const placeRows = [...placeGroups.entries()].sort(([a], [b]) => placeRank(a) - placeRank(b)).map(([key, items]) => [placeName(key), ...countRow(items)]);

  const listColumns: ReportColumn[] = [{ label: 'קוד כיסא', type: 'code' }, text('דגם'), text('מידה'), text('מצב'), text('מקום'), { label: 'תאריך רכישה', type: 'date' }];
  const listRows = chairs.map((c) => {
    const state = states.get(c.id)!;
    return [
      formatAssetCode(c.assetNumber),
      c.modelName,
      c.sizeLabel,
      REPORT_STATE_LABELS[state],
      state === 'unregistered' ? '' : (names.get(places.get(c.id) ?? '')?.name ?? 'לא ידוע'),
      c.acquisitionDate ? formatReportDate(c.acquisitionDate) : 'לא הוזן',
    ];
  });

  const empty = ownership === 'private' ? 'אין כיסאות פרטיים בסוף התקופה.' : 'אין כיסאות בסוף התקופה.';
  const notes: string[] = [];
  if (ownership === 'institution') notes.push('כיסאות פרטיים של מטופלים אינם נכללים – הם בדוח "כיסאות פרטיים".');
  if (hasUnregistered) notes.push('"לפני הרישום במערכת": כיסאות שנרכשו לפני סוף התקופה אבל נרשמו במערכת רק אחריו, ולכן אין להם מצב ומקום בתקופה הזו.');
  return {
    tables: [
      { title: 'לפי דגם ומידה', columns: modelColumns, rows: modelRows, totals: modelRows.length ? totalsOf(modelColumns, modelRows) : null, emptyText: empty },
      ...(department ? [] : [{ title: 'לפי מקום', columns: placeColumns, rows: placeRows, totals: placeRows.length ? totalsOf(placeColumns, placeRows) : null, emptyText: empty }]),
      { title: 'רשימת הכיסאות', columns: listColumns, rows: listRows, emptyText: 'אין כיסאות להצגה.' },
    ],
    notes,
  };
}

// ---------- 5. Chair requests ----------

async function requests(ctx: Ctx): Promise<Built> {
  const { db, startAt, endAt, asOf, department } = ctx;
  const rows = await db.chairRequest.findMany({
    where: { createdAt: { lt: asOf }, ...(department ? { patient: { departmentId: department.id } } : {}) },
    select: {
      modelId: true,
      model: { select: { name: true, sortOrder: true } },
      seatSizeId: true,
      seatSize: { select: { widthCm: true, depthCm: true } },
      status: true,
      createdAt: true,
      orderedAt: true,
      statusChangedAt: true,
    },
  });
  const inPeriod = (d: Date | null) => !!d && d >= startAt && d < endAt;
  const items = rows.map((r) => ({
    modelId: r.modelId,
    modelName: r.model.name,
    modelOrder: r.model.sortOrder,
    seatSizeId: r.seatSizeId,
    size: r.seatSize,
    sizeLabel: formatSeatSize(r.seatSize),
    opened: inPeriod(r.createdAt),
    ordered: inPeriod(r.orderedAt),
    received: r.status === 'received' && inPeriod(r.statusChangedAt),
    cancelled: r.status === 'cancelled' && inPeriod(r.statusChangedAt),
    openAtEnd: !((r.status === 'received' || r.status === 'cancelled') && r.statusChangedAt && r.statusChangedAt < asOf),
  }));
  // "הוזמן" was removed on 2026-12-17: the column is shown only for a period that has such old requests.
  const anyOrdered = items.some((i) => i.ordered);
  const columns = [text('דגם'), text('מידה'), num('נפתחו'), ...(anyOrdered ? [num('הוזמנו')] : []), num('התקבלו'), num('בוטלו'), num('פתוחות בסוף התקופה')];
  const tableRows = byModelAndSize(items)
    .map((g) => [
      g.first.modelName,
      g.first.sizeLabel,
      g.items.filter((i) => i.opened).length,
      ...(anyOrdered ? [g.items.filter((i) => i.ordered).length] : []),
      g.items.filter((i) => i.received).length,
      g.items.filter((i) => i.cancelled).length,
      g.items.filter((i) => i.openAtEnd).length,
    ])
    .filter((r) => r.slice(2).some((v) => v !== 0));
  const notes = ['"פתוחות" = בקשות שעדיין מחכות לכיסא.'];
  if (anyOrdered) notes.push('"הוזמנו" = בקשות ישנות. הסימון הזה כבר לא בשימוש.');
  if (department) notes.push(`רק בקשות של מטופלים שנמצאים היום במחלקת ${department.name}.`);
  return {
    tables: [{ title: 'לפי דגם ומידה', columns, rows: tableRows, totals: tableRows.length ? totalsOf(columns, tableRows) : null, emptyText: 'אין בקשות בתקופה הזו.' }],
    notes,
  };
}

/**
 * "פניות לפיזיותרפיה" (2026-12-14): the same numbers as the statistics of the requests screen – how
 * many were sent / handled in the period and the average time from sending to "טופל", by department
 * (the patient's department now) and by who asked. Never a name, never the text.
 */
async function physioRequestsReport(ctx: Ctx): Promise<Built> {
  const stats = await physioRequestStatsForRange(ctx.db, ctx.range, ctx.department?.id);
  // The handled requests one by one (2026-12-15): never the text; the patient only with "כולל שמות מטופלים".
  const handled = await ctx.db.physioRequest.findMany({
    where: { status: 'done', doneAt: { gte: ctx.startAt, lt: ctx.endAt }, ...(ctx.department ? { patient: { departmentId: ctx.department.id } } : {}) },
    select: { requestNumber: true, createdAt: true, doneAt: true, source: true, patient: { select: { firstName: true, lastName: true, firstNameEn: true, lastNameEn: true, department: { select: { name: true } } } } },
    orderBy: [{ doneAt: 'asc' }, { requestNumber: 'asc' }],
  });
  const listColumns: ReportColumn[] = [
    num('מספר פנייה'),
    { label: 'נשלחה', type: 'date' },
    { label: 'טופלה', type: 'date' },
    text('מחלקה'),
    text('מי פנה'),
    text('זמן טיפול'),
    ...(ctx.includeNames ? [text(REPORT_PATIENT_COLUMN)] : []),
  ];
  const listRows = handled.map((r) => [
    r.requestNumber,
    formatReportDate(r.createdAt),
    formatReportDate(r.doneAt!),
    r.patient.department.name,
    PHYSIO_REQUEST_SOURCE_LABELS[r.source],
    durationText((r.doneAt!.getTime() - r.createdAt.getTime()) / 3_600_000),
    ...(ctx.includeNames ? [formatPatientName(r.patient)] : []),
  ]);
  const rowsOf = (rows: PhysioRequestStatsRow[]) => rows.map((r) => [r.label, r.handled, durationText(r.averageHours)]);
  const notes = ['זמן טיפול = מהשליחה ועד "טופל".'];
  if (ctx.department) notes.push(`רק פניות של מטופלים שנמצאים היום במחלקת ${ctx.department.name}.`);
  return {
    tables: [
      {
        title: 'סיכום',
        columns: [num('נשלחו בתקופה'), num('טופלו בתקופה'), text('זמן טיפול ממוצע')],
        rows: [[stats.sent, stats.handled, durationText(stats.averageHours)]],
        totals: null,
        emptyText: '',
      },
      {
        title: 'לפי מחלקה',
        columns: [text('מחלקה'), num('טופלו'), text('זמן טיפול ממוצע')],
        rows: rowsOf(stats.byDepartment),
        totals: null,
        emptyText: 'אין פניות שטופלו בתקופה הזו.',
      },
      {
        title: 'לפי מי פנה',
        columns: [text('מי פנה'), num('טופלו'), text('זמן טיפול ממוצע')],
        rows: rowsOf(stats.bySource),
        totals: null,
        emptyText: 'אין פניות שטופלו בתקופה הזו.',
      },
      { title: 'הפניות שטופלו בתקופה', columns: listColumns, rows: listRows, totals: null, emptyText: 'אין פניות שטופלו בתקופה הזו.' },
    ],
    charts: physioRequestCharts(stats),
    notes,
  };
}
