import { useCan } from '../auth/useCan.ts';
import type { WheelchairStatus } from '@galgalook/shared';
import { ArrowLeftRight, Warehouse } from 'lucide-react';
import { Link } from 'react-router';
import { useDashboard } from '../api/hooks.ts';
import { PageHeader } from '../components/PageHeader.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { cardClass } from '../components/ui.ts';
import type { LocationCount } from '@galgalook/shared';
import { PlaceDot } from '../components/PlaceColor.tsx';
import { formatRelative } from '../lib/format.ts';
import { DepartmentModelChart } from './dashboard/DepartmentModelChart.tsx';

const statusCardStyle: Record<WheelchairStatus, string> = {
  available: 'border-s-teal-600',
  assigned: 'border-s-navy-700',
  in_repair: 'border-s-amber-500',
  retired: 'border-s-slate-400',
};

function StatCard({
  label,
  hint,
  value,
  accent,
  to,
  wide = false,
}: {
  label: string;
  hint?: string;
  value: number;
  accent: string;
  to?: string;
  /** Spans the full row on phones (used for the headline card). */
  wide?: boolean;
}) {
  const body = (
    <>
      <p className="text-sm font-medium text-navy-600">{label}</p>
      <p className="mt-1 text-3xl font-bold text-navy-950">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-navy-500">{hint}</p> : null}
    </>
  );
  const className = `${cardClass} block border-s-4 px-4 py-4 ${accent} ${wide ? 'col-span-2 sm:col-span-1' : ''}`;
  return to ? (
    <Link to={to} className={`${className} transition-shadow hover:shadow-md`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

/** How many chairs each storage room holds (unassigned, including those in repair). */
function StorageCounts({ data }: { data: LocationCount[] }) {
  if (data.length === 0) return null;
  return (
    <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby="storage-title" data-storage-counts>
      <h2 id="storage-title" className="flex items-center gap-2 text-lg font-bold text-navy-950">
        <Warehouse aria-hidden="true" className="size-5 text-teal-700" />
        כיסאות במחסנים
      </h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-3">
        {data.map((d) => (
          <li key={d.locationId}>
            <Link
              to={`/wheelchairs?location=${d.locationId}`}
              className="block rounded-lg border border-navy-100 px-4 py-3 transition-shadow hover:shadow-md"
            >
              <p className="flex items-center gap-2 text-sm font-medium text-navy-600">
                <PlaceDot color={d.color} />
                {d.name}
              </p>
              <p className="mt-1 text-2xl font-bold text-navy-950">{d.chairs}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DashboardPage() {
  const { data, isPending, isError, refetch } = useDashboard();
  const canManageRequests = useCan('requests.manage');
  const canCreateRequests = useCan('requests.create');

  return (
    <>
      <PageHeader title="לוח בקרה" />

      {isPending ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <div className="space-y-6">
          {/* One row of 6 cards (after the 4R review, 2026-12-02). Private chairs are never counted. */}
          <section aria-label="סיכום מצב המלאי" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard
              label="כל הכיסאות"
              value={data.byStatus.available + data.byStatus.assigned + data.byStatus.in_repair}
              hint="בלי כיסאות שהוצאו משימוש"
              accent="border-s-navy-300"
              to="/wheelchairs"
            />
            <StatCard label="זמינים" value={data.byStatus.available} accent={statusCardStyle.available} to="/wheelchairs?status=available" />
            <StatCard label="משויכים" value={data.byStatus.assigned} accent={statusCardStyle.assigned} to="/wheelchairs?status=assigned" />
            <StatCard
              label="בתיקון"
              hint={data.inRepairAssigned ? `מתוכם ${data.inRepairAssigned} משויכים למטופלים` : undefined}
              value={data.byStatus.in_repair}
              accent={statusCardStyle.in_repair}
              to="/maintenance"
            />
            {/* The waiting list: a physiotherapist counts only their own (no requests screen for them). */}
            <StatCard
              label={canManageRequests || !canCreateRequests ? 'בקשות פתוחות' : 'הבקשות הפתוחות שלך'}
              hint={data.urgentRequests > 0 ? (data.urgentRequests === 1 ? 'מתוכן אחת דחופה' : `מתוכן ${data.urgentRequests} דחופות`) : undefined}
              value={data.openRequests}
              accent={data.urgentRequests > 0 ? 'border-s-red-500' : 'border-s-sky-400'}
              to={canManageRequests ? '/requests' : undefined}
            />
            <StatCard label="הוצאו משימוש" value={data.byStatus.retired} accent={statusCardStyle.retired} to="/wheelchairs?status=retired" />
          </section>
          {data.privateChairs > 0 ? (
            <p className="text-sm text-navy-600" data-private-count>
              כיסאות פרטיים של מטופלים: {data.privateChairs} (לא נספרים למעלה)
            </p>
          ) : null}

          <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
            <div className="min-w-0 xl:col-span-2">
              <DepartmentModelChart data={data.byDepartment} models={data.models} />
            </div>

            <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby="recent-moves-title">
              <h2 id="recent-moves-title" className="flex items-center gap-2 text-lg font-bold text-navy-950">
                <ArrowLeftRight aria-hidden="true" className="size-5 text-teal-700" />
                תנועות אחרונות
              </h2>
              {data.recentMoves.length === 0 ? (
                <p className="mt-4 text-navy-600">אין תנועות להצגה.</p>
              ) : (
                <ul className="mt-4 divide-y divide-navy-100">
                  {data.recentMoves.slice(0, 4).map((m) => (
                    <li key={m.id} className="py-3">
                      <Link to={`/wheelchairs/${m.wheelchairId}`} className="font-semibold text-navy-900 underline-offset-2 hover:underline">
                        <span className="ltr-nums">{m.assetCode}</span>
                      </Link>
                      <p className="text-sm text-navy-700">
                        {m.fromLocationName ?? 'ללא מיקום'} ← {m.toLocationName}
                      </p>
                      <p className="text-xs text-navy-500">
                        {formatRelative(m.at)}
                        {m.reason ? ` · ${m.reason}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <StorageCounts data={data.byStorage} />
        </div>
      )}
    </>
  );
}
