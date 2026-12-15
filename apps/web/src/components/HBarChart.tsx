import type { ReportChart } from '@galgalook/shared';

/**
 * A simple horizontal bar chart (2026-12-15) – the "פניות לפיזיותרפיה" statistics and their report.
 * One series in one color (no legend needed), the value written next to each bar, a native tooltip on
 * hover, and the same numbers in a table for screen readers (the bars are hidden from them). Plain
 * HTML/CSS – no chart library – so it prints as it shows; the bars keep their color when printing and
 * stay dark enough to read in black and white.
 */
export function HBarChart({ chart, idPrefix = '' }: { chart: ReportChart; idPrefix?: string }) {
  const max = Math.max(0, ...chart.rows.map((r) => r.value));
  const titleId = `${idPrefix}chart-${chart.title}`;
  return (
    <figure className="report-chart min-w-0" aria-labelledby={titleId} data-bar-chart={chart.title}>
      <figcaption id={titleId} className="mb-2 font-bold text-navy-950">
        {chart.title}
      </figcaption>
      {chart.rows.length === 0 ? (
        <p className="text-sm text-navy-600">{chart.emptyText}</p>
      ) : (
        <>
          <ul aria-hidden="true" className="space-y-1.5">
            {chart.rows.map((r) => (
              <li key={r.label} className="grid grid-cols-[minmax(4.5rem,8rem)_minmax(2rem,1fr)_auto] items-center gap-2" title={`${r.label}: ${r.text}`} data-bar-row={r.label}>
                <span className="truncate text-sm text-navy-800">{r.label}</span>
                {/* The track fills the space; the bar is its share of the largest value. */}
                <span className="block min-w-0">
                  <span
                    className="report-bar block h-3 rounded-e-[4px] bg-teal-700 [print-color-adjust:exact]"
                    style={{ width: max > 0 ? `max(2px, ${(r.value / max) * 100}%)` : '2px' }}
                    data-bar-share={max > 0 ? Math.round((r.value / max) * 100) : 0}
                  />
                </span>
                <span className="text-sm font-semibold whitespace-nowrap text-navy-900">{r.text}</span>
              </li>
            ))}
          </ul>
          <table className="sr-only">
            <caption>{chart.title}</caption>
            <thead>
              <tr>
                <th scope="col">שם</th>
                <th scope="col">{chart.valueLabel}</th>
              </tr>
            </thead>
            <tbody>
              {chart.rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td>{r.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </figure>
  );
}
