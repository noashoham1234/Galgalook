import { durationText, REPORT_PERIOD_LABELS, REPORT_PERIODS, type ReportPeriod } from '@galgalook/shared';
import { BarChart3 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { usePhysioRequests, usePhysioRequestStats } from '../../api/physioRequests.ts';
import { useCan } from '../../auth/useCan.ts';
import { HeaderAction, PageHeader } from '../../components/PageHeader.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { cardClass, inputClass } from '../../components/ui.ts';
import { PhysioRequestRow, PhysioRequestWindow, SendPhysioRequestDialog } from './PhysioRequestParts.tsx';

type Tab = 'open' | 'done';

function currentQuarter(): { year: number; period: ReportPeriod } {
  const now = new Date();
  return { year: now.getFullYear(), period: (['q1', 'q2', 'q3', 'q4'] as const)[Math.floor(now.getMonth() / 3)]! };
}

/** Statistics of a calendar period – the same numbers as the "פניות לפיזיותרפיה" report. */
function Statistics() {
  const [choice, setChoice] = useState(currentQuarter);
  const stats = usePhysioRequestStats(choice.year, choice.period);
  const years = Array.from({ length: 5 }, (_, i) => currentQuarter().year - i);
  const s = stats.data;
  const cell = 'px-2 py-2 text-start [overflow-wrap:normal] sm:px-3';
  return (
    <details className={`${cardClass} p-4 sm:p-6`} data-physio-stats>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-lg font-bold text-navy-950">
        <BarChart3 aria-hidden="true" className="size-5 text-teal-700" />
        סטטיסטיקה
      </summary>
      <div className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 sm:max-w-md">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="physio-stats-year" className="font-medium text-navy-900">
              שנה
            </label>
            <select id="physio-stats-year" className={inputClass} value={choice.year} onChange={(e) => setChoice((c) => ({ ...c, year: Number(e.target.value) }))}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="physio-stats-period" className="font-medium text-navy-900">
              תקופה
            </label>
            <select id="physio-stats-period" className={inputClass} value={choice.period} onChange={(e) => setChoice((c) => ({ ...c, period: e.target.value as ReportPeriod }))}>
              {REPORT_PERIODS.map((p) => (
                <option key={p} value={p}>
                  {REPORT_PERIOD_LABELS[p]}
                </option>
              ))}
            </select>
          </div>
        </div>
        {stats.isPending ? (
          <LoadingState label="טוען…" />
        ) : stats.isError || !s ? (
          <ErrorState onRetry={() => void stats.refetch()} />
        ) : (
          <>
            <dl className="grid gap-3 sm:grid-cols-3" data-physio-stats-summary>
              <div className="rounded-lg bg-navy-50 p-3">
                <dt className="text-sm text-navy-700">טופלו</dt>
                <dd className="text-2xl font-bold text-navy-950" data-stat="handled">
                  {s.handled}
                </dd>
              </div>
              <div className="rounded-lg bg-navy-50 p-3">
                <dt className="text-sm text-navy-700">זמן טיפול ממוצע</dt>
                <dd className="text-2xl font-bold text-navy-950" data-stat="average">
                  {durationText(s.averageHours)}
                </dd>
              </div>
              <div className="rounded-lg bg-navy-50 p-3">
                <dt className="text-sm text-navy-700">נשלחו בתקופה</dt>
                <dd className="text-2xl font-bold text-navy-950" data-stat="sent">
                  {s.sent}
                </dd>
              </div>
            </dl>
            {[
              { title: 'לפי מחלקה', rows: s.byDepartment, head: 'מחלקה', key: 'department' },
              { title: 'לפי מי פנה', rows: s.bySource, head: 'מי פנה', key: 'source' },
            ].map((t) => (
              <div key={t.key} className="overflow-x-auto">
                <h3 className="mb-2 font-bold text-navy-950">{t.title}</h3>
                {t.rows.length === 0 ? (
                  <p className="text-navy-600">אין בקשות שטופלו בתקופה.</p>
                ) : (
                  <table className="w-full text-navy-900" data-physio-stats-table={t.key}>
                    <thead>
                      <tr className="border-b border-navy-100 text-sm text-navy-600">
                        <th scope="col" className={cell}>
                          {t.head}
                        </th>
                        <th scope="col" className={cell}>
                          טופלו
                        </th>
                        <th scope="col" className={cell}>
                          זמן טיפול ממוצע
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {t.rows.map((r) => (
                        <tr key={r.label} className="border-b border-navy-50">
                          <th scope="row" className={`${cell} font-semibold`}>
                            {r.label}
                          </th>
                          <td className={`${cell} ltr-nums`}>{r.handled}</td>
                          <td className={cell}>{durationText(r.averageHours)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </details>
  );
}

/**
 * "פניות לפיזיותרפיה" (2026-12-14): open requests (the oldest first – handled first) and handled ones;
 * management sends ("פנייה חדשה") and may show only theirs ("רק שלי"); physiotherapy moves the steps.
 * A physiotherapist sees the departments they starred; the physio manager and management – all.
 */
export function PhysioRequestsPage() {
  const canSend = useCan('physioRequests.send');
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('open');
  const [mine, setMine] = useState(false);
  const [sending, setSending] = useState(false);
  const requests = usePhysioRequests({ tab, mine: canSend && mine });
  const highlight = params.get('request');

  // From the bell ("?request=<id>"): the request window opens, and the row is scrolled to and marked.
  const closeWindow = () =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('request');
        return next;
      },
      { replace: true },
    );
  const openWindow = (id: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('request', id);
      return next;
    });
  useEffect(() => {
    if (!highlight || !requests.data) return;
    const number = requests.data.find((r) => r.id === highlight)?.number;
    if (number !== undefined) document.querySelector(`[data-physio-request="${number}"]`)?.scrollIntoView({ block: 'center' });
  }, [highlight, requests.data]);

  const tabClass = (active: boolean) =>
    `min-h-11 border-b-2 px-4 font-medium ${active ? 'border-teal-600 text-teal-800' : 'border-transparent text-navy-600 hover:text-navy-900'}`;
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'open', label: 'פתוחות' },
    { id: 'done', label: 'טופלו' },
  ];
  const list = requests.data ?? [];

  return (
    <>
      <PageHeader title="פניות לפיזיותרפיה" mainAction={canSend ? <HeaderAction label="פנייה חדשה" onClick={() => setSending(true)} /> : null} />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div role="tablist" aria-label="פניות לפיזיותרפיה" className="flex gap-2 border-b border-navy-100">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`physio-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="physio-panel"
              className={tabClass(tab === t.id)}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        {canSend ? (
          <label className="flex min-h-11 items-center gap-2 font-medium text-navy-900">
            <input type="checkbox" className="size-5 accent-teal-700" checked={mine} onChange={(e) => setMine(e.target.checked)} data-physio-mine />
            רק שלי
          </label>
        ) : null}
      </div>
      <section id="physio-panel" role="tabpanel" aria-labelledby={`physio-tab-${tab}`} className={`${cardClass} mb-6`} data-physio-list={tab}>
        {requests.isPending ? (
          <LoadingState label="טוען פניות…" />
        ) : requests.isError ? (
          <ErrorState onRetry={() => void requests.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState title={tab === 'open' ? 'אין פניות פתוחות' : 'עדיין אין פניות שטופלו'} />
        ) : (
          <ul className="divide-y divide-navy-100">
            {list.map((r) => (
              <PhysioRequestRow key={r.id} request={r} highlight={r.id === highlight} onOpen={() => openWindow(r.id)} />
            ))}
          </ul>
        )}
      </section>
      <Statistics />
      {highlight ? <PhysioRequestWindow key={highlight} requestId={highlight} onClose={closeWindow} /> : null}
      {sending ? <SendPhysioRequestDialog onClose={() => setSending(false)} /> : null}
    </>
  );
}
