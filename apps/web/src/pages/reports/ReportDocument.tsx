import { Fragment } from 'react';
import { HBarChart } from '../../components/HBarChart.tsx';
import { PARTIAL_PERIOD_NOTE, REPORT_APP_NAME, REPORT_NAMES_WARNING, reportHeaderLines, type ReportColumn, type ReportTable, type ReportView } from '@galgalook/shared';
import { TriangleAlert } from 'lucide-react';
import { AppLogoMark } from '../../components/AppLogoMark.tsx';

/**
 * One report as a document (Phase 6a): the header the Ministry of Health audits need – the
 * institution's name and logo, the report, the period, the department, when and by whom it was
 * produced – then the notes and the tables. The same component prints (6b). The institution's logo
 * and name on the right, GalgaLook's on the left (user, 2026-12-09). Patient names only when the
 * report was asked "כולל שמות מטופלים" – then the warning line says so.
 */
export function ReportDocument({
  view,
  institution,
  idPrefix = 'report',
}: {
  view: ReportView;
  institution: { name: string | null; logo: string | null };
  /** The screen copy and the printed copy are both in the page – their ids must differ. */
  idPrefix?: string;
}) {
  const header = reportHeaderLines(view, institution.name);
  return (
    <article className="space-y-6" aria-labelledby={`${idPrefix}-title`} data-report={view.kind}>
      <header className="space-y-1 border-b-2 border-navy-900 pb-4 text-center" data-report-header>
        {/* Top row (user, 2026-12-09): the institution on the right, GalgaLook on the left – the same
            logo height (rounded corners) and the same name size. */}
        <div className="mb-4 flex items-center justify-between gap-6 text-start">
          <div className="flex min-h-14 min-w-0 items-center gap-3" data-report-institution>
            {institution.logo ? <img src={institution.logo} alt="" className="h-14 w-auto max-w-40 shrink-0 rounded-xl object-contain" /> : null}
            {header.institution ? <p className="text-lg font-semibold text-navy-800">{header.institution}</p> : null}
          </div>
          <div className="flex min-h-14 shrink-0 items-center gap-3" data-report-app>
            <p className="text-lg font-semibold text-navy-800">{REPORT_APP_NAME}</p>
            <AppLogoMark className="size-14 shrink-0 rounded-xl" />
          </div>
        </div>
        <h2 id={`${idPrefix}-title`} className="text-2xl font-bold text-navy-950">
          {view.title}
        </h2>
        {view.includesNames ? (
          <p className="flex items-center justify-center gap-2 font-bold text-red-800" data-report-names-warning>
            <TriangleAlert aria-hidden="true" className="size-5 shrink-0" />
            {REPORT_NAMES_WARNING}
          </p>
        ) : null}
        <p className="text-navy-800" data-report-period>
          {header.period}
        </p>
        <p className="text-navy-800" data-report-department>
          {header.department}
        </p>
        <p className="text-sm text-navy-600" data-report-produced>
          {header.produced}
        </p>
      </header>

      {view.partial || view.notes.length ? (
        <ul className="list-disc space-y-1 ps-5 text-navy-800" data-report-notes>
          {view.partial ? <li>{PARTIAL_PERIOD_NOTE(view.asOf)}</li> : null}
          {view.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}

      {view.tables.map((table, i) => (
        <Fragment key={table.title}>
          <ReportTableView table={table} />
          {/* The charts come after the first (summary) table (2026-12-15). */}
          {i === 0 && view.charts.length ? (
            <section aria-label="גרפים" className="grid gap-6 break-inside-avoid-page sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-2" data-report-charts>
              {view.charts.map((chart) => (
                <HBarChart key={chart.title} chart={chart} idPrefix={idPrefix} />
              ))}
            </section>
          ) : null}
        </Fragment>
      ))}
    </article>
  );
}

const ltr = (c: ReportColumn) => c.type !== 'text';

function ReportTableView({ table }: { table: ReportTable }) {
  return (
    <section aria-label={table.title} data-report-table={table.title} className="break-inside-avoid-page">
      <h3 className="mb-2 text-lg font-bold text-navy-950">{table.title}</h3>
      {table.rows.length === 0 ? (
        <p className="rounded-lg bg-navy-50 p-3 text-navy-700">{table.emptyText}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-navy-900">
            <thead>
              <tr className="border-b-2 border-navy-200 text-sm text-navy-700">
                {table.columns.map((c) => (
                  <th key={c.label} scope="col" className="px-2 py-2 text-start font-semibold [overflow-wrap:normal]">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {table.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => {
                    const column = table.columns[i]!;
                    const content = ltr(column) ? <span className="ltr-nums whitespace-nowrap">{cell}</span> : cell;
                    return i === 0 ? (
                      <th key={i} scope="row" className="px-2 py-1.5 text-start font-semibold">
                        {content}
                      </th>
                    ) : (
                      <td key={i} className="px-2 py-1.5 text-start">
                        {content}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            {table.totals ? (
              <tfoot>
                <tr className="border-t-2 border-navy-300 font-bold" data-report-totals>
                  {table.totals.map((cell, i) =>
                    i === 0 ? (
                      <th key={i} scope="row" className="px-2 py-2 text-start">
                        {cell}
                      </th>
                    ) : (
                      <td key={i} className="px-2 py-2 text-start">
                        {cell === '' ? null : <span className="ltr-nums">{cell}</span>}
                      </td>
                    ),
                  )}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      )}
    </section>
  );
}
