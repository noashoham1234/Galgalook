import { useCan } from '../auth/useCan.ts';
import { OPERATIONAL_STATUSES, WHEELCHAIR_STATUSES, type WheelchairStatus } from '@galgalook/shared';
import { ArrowLeftRight, Plus, Warehouse } from 'lucide-react';
import { Link } from 'react-router';
import { useDashboard } from '../api/hooks.ts';
import { GuardedLink } from '../auth/permissions.tsx';
import type { LocationCount } from '../api/types.ts';
import { DemoNotice } from '../components/DemoBadge.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { buttonClass, cardClass } from '../components/ui.ts';
import { statusLabels } from '../i18n/he.ts';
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

function StorageCounts({ data }: { data: LocationCount[] }) {
  return (
    <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby="storage-title">
      <h2 id="storage-title" className="flex items-center gap-2 text-lg font-bold text-navy-950">
        <Warehouse aria-hidden="true" className="size-5 text-teal-700" />
        כיסאות במחסנים
      </h2>
      <p className="mt-1 text-sm text-navy-600">כיסאות שאינם משויכים, כולל כיסאות בתיקון.</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-3">
        {data.map((d) => (
          <li key={d.locationId}>
            <Link
              to={`/wheelchairs?location=${d.locationId}`}
              className="block rounded-lg border border-navy-100 px-4 py-3 transition-shadow hover:shadow-md"
            >
              <p className="text-sm font-medium text-navy-600">{d.name}</p>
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
      <PageHeader
        title="לוח בקרה"
        description="תמונת מצב של מלאי כיסאות הגלגלים"
        actions={
          <GuardedLink permission="chairs.edit" to="/wheelchairs/new" className={buttonClass('primary')}>
            <Plus aria-hidden="true" className="size-5" />
            הוספת כיסא
          </GuardedLink>
        }
      />
      <div className="mb-6">
        <DemoNotice />
      </div>

      {isPending ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <div className="space-y-6">
          <section aria-label="סיכום מצב המלאי" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard
              label="סה״כ כיסאות תקינים"
              hint="זמינים + משויכים"
              value={data.totalOperational}
              accent="border-s-navy-300"
              to={`/wheelchairs?${OPERATIONAL_STATUSES.map((s) => `status=${s}`).join('&')}`}
              wide
            />
            {WHEELCHAIR_STATUSES.map((status) => (
              <StatCard
                key={status}
                label={statusLabels[status]}
                hint={
                  status === 'assigned'
                    ? 'משויכים ותקינים'
                    : status === 'in_repair'
                      ? `מתוכם ${data.inRepairAssigned} משויכים למטופלים`
                      : undefined
                }
                value={data.byStatus[status]}
                accent={statusCardStyle[status]}
                to={`/wheelchairs?status=${status}`}
              />
            ))}
            {/* Chairs still assigned to patients who left: a reminder to bring them back to storage. */}
            <StatCard
              label="כיסאות של מטופלים שעזבו"
              hint={data.leftPatientChairs > 0 ? 'יש להחזיר אותם למחסן' : 'אין כיסאות להחזרה'}
              value={data.leftPatientChairs}
              accent="border-s-rose-500"
              to="/wheelchairs?left=1"
              wide
            />
          </section>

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
                  {data.recentMoves.map((m) => (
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

          <section aria-label="הזמנות ובקשות" className="grid gap-3 sm:grid-cols-2">
            {/* The waiting list (4d): active requests the viewer may see; a physiotherapist – their own. */}
            <StatCard
              label={canManageRequests || !canCreateRequests ? 'בקשות פתוחות לכיסאות' : 'הבקשות הפתוחות שלך'}
              hint={data.urgentRequests > 0 ? (data.urgentRequests === 1 ? 'מתוכן אחת דחופה' : `מתוכן ${data.urgentRequests} דחופות`) : 'אין בקשות דחופות'}
              value={data.openRequests}
              accent={data.urgentRequests > 0 ? 'border-s-red-500' : 'border-s-sky-400'}
              to="/requests"
            />
            <div className={`${cardClass} border-dashed px-4 py-4`}>
              <p className="text-sm font-medium text-navy-600">הזמנות פתוחות</p>
              <p className="mt-1 text-navy-500">יוצג החל משלב 5 (הזמנות וקליטה)</p>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
