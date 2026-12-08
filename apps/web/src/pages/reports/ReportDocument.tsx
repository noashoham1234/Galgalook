import { formatReportDate, type ReportColumn, type ReportTable, type ReportView } from '@galgalook/shared';
import { formatDateTime } from '../../lib/format.ts';

/**
 * One report as a document (Phase 6a): the header the Ministry of Health audits need – the
 * institution's name and logo, the report, the period, the department, when and by whom it was
 * produced – then the notes and the tables. The same component prints (6b). No patient details:
 * the server never sends any.
 */
export function ReportDocument({ view, institution }: { view: ReportView; institution: { name: string | null; logo: string | null } }) {
  return (
    <article className="space-y-6" aria-labelledby="report-title" data-report={view.kind}>
      <header className="flex items-start justify-between gap-6 border-b-2 border-navy-900 pb-4" data-report-header>
        <div className="min-w-0 space-y-1">
          {institution.name ? <p className="text-lg font-semibold text-navy-800">{institution.name}</p> : null}
          <h2 id="report-title" className="text-2xl font-bold text-navy-950">
            {view.title}
          </h2>
          <p className="text-navy-800" data-report-period>
            {view.periodLabel}{' '}
            <span className="ltr-nums whitespace-nowrap">
              ({formatReportDate(view.startDate)} – {formatReportDate(view.lastDate)})
            </span>
          </p>
          <p className="text-navy-800" data-report-department>
            {view.department ? `מחלקת ${view.department.name}` : 'כל המחלקות'}
          </p>
          <p className="text-sm text-navy-600" data-report-produced>
            הופק ב-<span className="ltr-nums">{formatDateTime(view.producedAt)}</span>
            {view.producedBy ? ` על ידי ${view.producedBy}` : ''}
          </p>
        </div>
        {institution.logo ? <img src={institution.logo} alt="" className="max-h-20 max-w-40 shrink-0 object-contain" /> : null}
      </header>

      {view.partial || view.notes.length ? (
        <ul className="list-disc space-y-1 ps-5 text-navy-800" data-report-notes>
          {view.partial ? (
            <li>
              התקופה עוד לא הסתיימה – המצב &quot;בסוף התקופה&quot; הוא נכון ל-<span className="ltr-nums">{formatDateTime(view.asOf)}</span>.
            </li>
          ) : null}
          {view.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}

      {view.tables.map((table) => (
        <ReportTableView key={table.title} table={table} />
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
