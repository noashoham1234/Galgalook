import {
  compareSeatSizes,
  daysSince,
  formatSeatSize,
  jerusalemDayStart,
  MANAGEMENT_REPAIR_OVERDUE_DAYS,
  periodRange,
  REQUEST_AVERAGE_WINDOW_DAYS,
  type ManagementDashboard,
  type ReportPeriod,
} from '@galgalook/shared';
import { activeRequestWhere } from '../chair-requests/chair-requests.service.ts';
import type { PrismaClient } from '../generated/prisma/client.ts';
import { physioRequestStatsForRange } from '../physio-requests/physio-request-stats.ts';

const DAY_MS = 86_400_000;
const QUARTERS = [1, 2, 3, 4] as const;
const periodOf = (quarter: number) => `q${quarter}` as ReportPeriod;

/** Today's year and quarter in Israel. */
function currentQuarter(now: Date): { year: number; quarter: number } {
  const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit' }).format(now).split('-').map(Number) as [number, number];
  return { year, quarter: Math.ceil(month / 3) };
}

/**
 * The numbers of the management dashboard (2026-12-17). `details` = "מנהל/ת מוסד" (the requests to
 * physiotherapy and the chair requests); "הנהלה בכירה" gets only the chairs. No patient names are read.
 */
export async function buildManagementDashboard(db: PrismaClient, details: boolean, now = new Date()): Promise<ManagementDashboard> {
  const { year, quarter } = currentQuarter(now);
  const quarterRange = periodRange(year, periodOf(quarter));
  const quarterStart = jerusalemDayStart(quarterRange.start);

  const [chairs, departments, bought, retired] = await Promise.all([
    db.wheelchair.findMany({
      where: { lifecycle: 'active' },
      select: {
        condition: true,
        ownership: true,
        createdAt: true,
        assignments: { where: { endedAt: null }, select: { patient: { select: { departmentId: true } } } },
        repairs: { where: { closedAt: null }, select: { openedAt: true } },
      },
    }),
    db.department.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true } }),
    db.wheelchair.findMany({
      where: { ownership: 'institution', acquisitionDate: { gte: new Date(`${year}-01-01T00:00:00Z`), lt: new Date(`${year + 1}-01-01T00:00:00Z`) } },
      select: { acquisitionDate: true },
    }),
    db.wheelchair.findMany({
      where: { ownership: 'institution', retiredAt: { gte: jerusalemDayStart(`${year}-01-01`), lt: jerusalemDayStart(`${year + 1}-01-01`) } },
      select: { retiredAt: true },
    }),
  ]);

  const perDepartment = new Map<string, { institution: number; private: number }>();
  const counts = { inUse: 0, available: 0, inRepair: 0, repairOverdue: 0, private: 0, addedThisQuarter: 0 };
  for (const c of chairs) {
    if (c.ownership === 'private') counts.private++;
    if (c.createdAt >= quarterStart) counts.addedThisQuarter++;
    if (c.condition === 'in_repair') {
      counts.inRepair++;
      const openedAt = c.repairs[0]?.openedAt;
      if (openedAt && now.getTime() - openedAt.getTime() > MANAGEMENT_REPAIR_OVERDUE_DAYS * DAY_MS) counts.repairOverdue++;
    } else if (c.assignments.length > 0) counts.inUse++;
    else counts.available++;
    const departmentId = c.assignments[0]?.patient.departmentId;
    if (departmentId) {
      const row = perDepartment.get(departmentId) ?? { institution: 0, private: 0 };
      row[c.ownership]++;
      perDepartment.set(departmentId, row);
    }
  }

  const quarterOfDate = (d: Date) => Math.floor(d.getUTCMonth() / 3) + 1; // a calendar date, stored as UTC midnight
  const result: ManagementDashboard = {
    chairs: { total: chairs.length, ...counts, inUsePercent: chairs.length ? Math.round((counts.inUse / chairs.length) * 100) : 0 },
    byDepartment: departments
      .map((d) => ({ departmentId: d.id, name: d.name, ...(perDepartment.get(d.id) ?? { institution: 0, private: 0 }) }))
      .sort((a, b) => b.institution + b.private - (a.institution + a.private)),
    year,
    quarters: QUARTERS.map((q) => ({
      quarter: q,
      purchased: bought.filter((c) => quarterOfDate(c.acquisitionDate!) === q).length,
      retired: retired.filter((c) => currentQuarter(c.retiredAt!).quarter === q).length,
    })),
  };
  if (!details) return result;

  const [stats, sent, openNow, waiting, received] = await Promise.all([
    physioRequestStatsForRange(db, quarterRange, undefined),
    db.physioRequest.findMany({ where: { createdAt: { gte: quarterStart } }, select: { status: true, source: true } }),
    db.physioRequest.count({ where: { status: { not: 'done' } } }),
    db.chairRequest.findMany({
      where: { ...activeRequestWhere, patient: { active: true } },
      select: { id: true, note: true, createdAt: true, model: { select: { name: true } }, seatSize: true, patient: { select: { department: { select: { name: true } } } } },
    }),
    db.chairRequest.findMany({
      where: { status: 'received', statusChangedAt: { gte: new Date(now.getTime() - REQUEST_AVERAGE_WINDOW_DAYS * DAY_MS) } },
      select: { createdAt: true, statusChangedAt: true },
    }),
  ]);
  const ofStatus = (status: (typeof sent)[number]['status']) => sent.filter((r) => r.status === status).length;
  const ofSource = (source: (typeof sent)[number]['source']) => sent.filter((r) => r.source === source).length;
  waiting.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || compareSeatSizes(a.seatSize, b.seatSize));
  return {
    ...result,
    physio: {
      sent: sent.length,
      openNow,
      averageHours: stats.averageHours,
      byStatus: { requested: ofStatus('requested'), in_progress: ofStatus('in_progress'), done: ofStatus('done') },
      bySource: { family: ofSource('family'), private_caregiver: ofSource('private_caregiver') },
    },
    requests: {
      waiting: waiting.map((r) => ({
        id: r.id,
        modelName: r.model.name,
        seatSizeLabel: formatSeatSize(r.seatSize),
        departmentName: r.patient.department.name,
        reason: r.note,
        days: daysSince(r.createdAt, now),
      })),
      averageDays: received.length ? received.reduce((sum, r) => sum + (r.statusChangedAt!.getTime() - r.createdAt.getTime()) / DAY_MS, 0) / received.length : null,
    },
  };
}
