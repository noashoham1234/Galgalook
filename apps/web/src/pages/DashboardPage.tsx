import { OPERATIONAL_STATUSES, WHEELCHAIR_STATUSES, type WheelchairStatus } from '@galgalook/shared';
import { ArrowLeftRight, Plus, Warehouse } from 'lucide-react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useDashboard } from '../api/hooks.ts';
import { GuardedLink } from '../auth/permissions.tsx';
import type { LocationCount } from '../api/types.ts';
import { DemoNotice } from '../components/DemoBadge.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { buttonClass, cardClass } from '../components/ui.ts';
import { statusLabels } from '../i18n/he.ts';
import { formatRelative } from '../lib/format.ts';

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

const BAR_COLOR = '#1b3354'; // navy-900

function DepartmentChart({ data }: { data: LocationCount[] }) {
  return (
    <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby="dept-chart-title">
      <h2 id="dept-chart-title" className="text-lg font-bold text-navy-950">
        כיסאות לפי מחלקה
      </h2>
      <p className="mt-1 text-sm text-navy-600">
        מספר הכיסאות המשויכים למטופלי כל מחלקה, כולל כיסאות משויכים שנמצאים בתיקון.
      </p>
      <div className="mt-4 h-72" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e1e8f1" vertical={false} />
            <XAxis dataKey="name" reversed tick={{ fontSize: 12, fill: '#2f4667' }} interval={0} />
            <YAxis orientation="right" allowDecimals={false} tick={{ fontSize: 12, fill: '#2f4667' }} width={32} />
            <Tooltip cursor={{ fill: '#f2f5f9' }} />
            <Bar dataKey="chairs" name="כיסאות" fill={BAR_COLOR} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* Accessible equivalent of the chart */}
      <table className="sr-only">
        <caption>כיסאות לפי מחלקה</caption>
        <thead>
          <tr>
            <th scope="col">מחלקה</th>
            <th scope="col">כיסאות</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.locationId}>
              <th scope="row">{d.name}</th>
              <td>{d.chairs}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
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
          <section aria-label="סיכום מצב המלאי" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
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
          </section>

          <div className="grid gap-6 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <DepartmentChart data={data.byDepartment} />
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
            <div className={`${cardClass} border-dashed px-4 py-4`}>
              <p className="text-sm font-medium text-navy-600">הזמנות פתוחות</p>
              <p className="mt-1 text-navy-500">יוצג החל משלב 5 (הזמנות וקליטה)</p>
            </div>
            <div className={`${cardClass} border-dashed px-4 py-4`}>
              <p className="text-sm font-medium text-navy-600">בקשות שלא נענו</p>
              <p className="mt-1 text-navy-500">יוצג החל משלב 5 (מעקב ביקוש)</p>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
