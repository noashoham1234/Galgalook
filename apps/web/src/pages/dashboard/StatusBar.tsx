import type { DashboardSummary, WheelchairStatus } from '@galgalook/shared';
import { Link } from 'react-router';
import { cardClass } from '../../components/ui.ts';
import { statusLabels } from '../../i18n/he.ts';

/**
 * The status colors of the app (the status tags and the cards' edges). Each part also has its name
 * and number in the legend, so it is never told by color alone.
 */
const STATUS_COLORS: Record<WheelchairStatus, string> = {
  available: '#0d9488', // teal-600
  assigned: '#1b3354', // navy-900
  in_repair: '#f59e0b', // amber-500
  retired: '#94a3b8', // slate-400
};
const ORDER: WheelchairStatus[] = ['available', 'assigned', 'in_repair', 'retired'];

/**
 * "כל הכיסאות לפי מצב" (2026-12-07): one horizontal bar split by status, with a legend and the
 * numbers. Each part (and its legend row) opens the chair list filtered to that status. Private
 * chairs are not included (they have their own card).
 */
export function StatusBar({ byStatus }: { byStatus: DashboardSummary['byStatus'] }) {
  const total = ORDER.reduce((sum, s) => sum + byStatus[s], 0);
  const parts = ORDER.filter((s) => byStatus[s] > 0);
  const link = (s: WheelchairStatus) => `/wheelchairs?status=${s}`;
  const percent = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  return (
    <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby="status-bar-title" data-status-bar>
      <h2 id="status-bar-title" className="text-lg font-bold text-navy-950">
        כל הכיסאות לפי מצב
      </h2>
      {total === 0 ? (
        <p className="mt-3 text-navy-600">אין כיסאות להצגה.</p>
      ) : (
        <>
          {/* The bar itself is for the eye; the legend below has the same links and numbers for everyone. */}
          <div className="mt-4 flex h-8 w-full gap-0.5 overflow-hidden rounded-md" aria-hidden="true">
            {parts.map((s) => (
              <Link
                key={s}
                to={link(s)}
                tabIndex={-1}
                title={`${statusLabels[s]}: ${byStatus[s]} (${percent(byStatus[s])}%)`}
                className="h-full transition-opacity first:rounded-s-md last:rounded-e-md hover:opacity-80"
                style={{ width: `${(byStatus[s] / total) * 100}%`, backgroundColor: STATUS_COLORS[s], minWidth: '0.5rem' }}
                data-status-part={s}
              />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2" aria-label="מקרא מצבים">
            {ORDER.map((s) => (
              <li key={s}>
                <Link to={link(s)} className="inline-flex min-h-9 items-center gap-2 text-navy-800 hover:underline" data-status-legend={s}>
                  <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: STATUS_COLORS[s] }} />
                  {statusLabels[s]}
                  <span className="font-bold text-navy-950 tabular-nums">{byStatus[s]}</span>
                  <span className="text-sm text-navy-500 tabular-nums">({percent(byStatus[s])}%)</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
