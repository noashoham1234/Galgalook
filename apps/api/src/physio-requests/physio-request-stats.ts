import {
  jerusalemDayStart,
  PHYSIO_REQUEST_SOURCE_LABELS,
  PHYSIO_REQUEST_SOURCES,
  periodLabel,
  periodRange,
  type PhysioRequestStats,
  type PhysioRequestStatsRow,
  type ReportPeriod,
} from '@galgalook/shared';
import type { PrismaClient } from '../generated/prisma/client.ts';

/**
 * Statistics of "פניות לפיזיותרפיה" for a calendar period (decorator-free: the requests screen and
 * the "דוחות" report use it). "טופלו" = reached "טופל" in the period; the average is from sending
 * until "טופל"; by department = the patient's department now; no patient names.
 */
export function physioRequestStats(
  db: Pick<PrismaClient, 'physioRequest' | 'department'>,
  year: number,
  period: ReportPeriod,
  departmentId?: string,
): Promise<PhysioRequestStats> {
  return physioRequestStatsForRange(db, periodRange(year, period), departmentId, periodLabel(year, period));
}

/** The same for a range of calendar dates (the "פניות לפיזיותרפיה" report). */
export async function physioRequestStatsForRange(
  db: Pick<PrismaClient, 'physioRequest' | 'department'>,
  range: { start: string; end: string; lastDay: string },
  departmentId: string | undefined,
  label = '',
): Promise<PhysioRequestStats> {
  const from = jerusalemDayStart(range.start);
  const to = jerusalemDayStart(range.end);
  const inDepartment = departmentId ? { patient: { departmentId } } : {};
  const [done, sent, departments] = await Promise.all([
    db.physioRequest.findMany({
      where: { status: 'done', doneAt: { gte: from, lt: to }, ...inDepartment },
      select: { createdAt: true, doneAt: true, source: true, patient: { select: { departmentId: true } } },
    }),
    db.physioRequest.count({ where: { createdAt: { gte: from, lt: to }, ...inDepartment } }),
    db.department.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true } }),
  ]);
  const hours = (r: (typeof done)[number]) => (r.doneAt!.getTime() - r.createdAt.getTime()) / 3_600_000;
  const row = (label: string, rows: typeof done): PhysioRequestStatsRow => ({
    label,
    handled: rows.length,
    averageHours: rows.length ? Math.round((rows.reduce((t, r) => t + hours(r), 0) / rows.length) * 10) / 10 : null,
  });
  const total = row('', done);
  return {
    periodLabel: label,
    from: range.start,
    to: range.lastDay,
    handled: total.handled,
    averageHours: total.averageHours,
    sent,
    byDepartment: departments
      .map((d) => row(d.name, done.filter((r) => r.patient.departmentId === d.id)))
      .filter((r) => r.handled > 0),
    bySource: PHYSIO_REQUEST_SOURCES.map((s) => row(PHYSIO_REQUEST_SOURCE_LABELS[s], done.filter((r) => r.source === s))),
  };
}
