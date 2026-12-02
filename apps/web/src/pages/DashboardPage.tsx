import { useCan } from '../auth/useCan.ts';
import { OPERATIONAL_STATUSES, type WheelchairStatus } from '@galgalook/shared';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { useDashboard } from '../api/hooks.ts';
import { GuardedLink } from '../auth/permissions.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { buttonClass, cardClass } from '../components/ui.ts';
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

export function DashboardPage() {
  const { data, isPending, isError, refetch } = useDashboard();
  const canManageRequests = useCan('requests.manage');
  const canCreateRequests = useCan('requests.create');

  return (
    <>
      <PageHeader
        title="לוח בקרה"
        actions={
          <GuardedLink permission="chairs.edit" to="/wheelchairs/new" className={buttonClass('primary')}>
            <Plus aria-hidden="true" className="size-5" />
            הוספת כיסא
          </GuardedLink>
        }
      />

      {isPending ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <div className="space-y-6">
          {/* One row of 4 cards (4R-f, 2026-12-02): what needs attention at a glance. */}
          <section aria-label="סיכום מצב המלאי" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="כיסאות תקינים"
              hint={`זמינים ${data.byStatus.available} · משויכים ${data.byStatus.assigned}`}
              value={data.totalOperational}
              accent="border-s-navy-300"
              to={`/wheelchairs?${OPERATIONAL_STATUSES.map((st) => `status=${st}`).join('&')}`}
            />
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
              hint={data.urgentRequests > 0 ? (data.urgentRequests === 1 ? 'מתוכן אחת דחופה' : `מתוכן ${data.urgentRequests} דחופות`) : 'אין בקשות דחופות'}
              value={data.openRequests}
              accent={data.urgentRequests > 0 ? 'border-s-red-500' : 'border-s-sky-400'}
              to={canManageRequests ? '/requests' : undefined}
            />
            {/* Chairs still assigned to patients who left: a reminder to bring them back to storage. */}
            <StatCard
              label="כיסאות של מטופלים שעזבו"
              hint={data.leftPatientChairs > 0 ? 'יש להחזיר אותם למחסן' : undefined}
              value={data.leftPatientChairs}
              accent="border-s-rose-500"
              to="/wheelchairs?left=1"
            />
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
        </div>
      )}
    </>
  );
}
