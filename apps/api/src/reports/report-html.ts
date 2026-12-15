import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { PARTIAL_PERIOD_NOTE, REPORT_APP_NAME, REPORT_NAMES_WARNING, reportHeaderLines, type ReportCell, type ReportColumn, type ReportView } from '@galgalook/shared';
import { WHEELIT_LOGO_SVG_BASE64 } from './wheelit-logo.ts';

/**
 * The report as one HTML page for the PDF ("שמירה כ-PDF", user 2026-12-09) – the same layout as the
 * screen and the printed page: the institution's logo + name on the right, Wheelit's on the left,
 * the header lines, the warning of a report with patient names, notes, tables (headers repeat on
 * every page, rows never split). Hebrew in the Heebo font, embedded, so the server needs no fonts.
 * Every text from the database is escaped. Decorator-free.
 */

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

let fontCss: string | null = null;
/** The Heebo @font-face rules with the font files inside (read once). */
function heeboCss(): string {
  if (fontCss !== null) return fontCss;
  const require = createRequire(import.meta.url);
  const dir = dirname(require.resolve('@fontsource-variable/heebo'));
  const css = readFileSync(join(dir, 'index.css'), 'utf8');
  fontCss = css.replace(/url\(\.\/files\/([^)]+\.woff2)\)/g, (_, file: string) => `url(data:font/woff2;base64,${readFileSync(join(dir, 'files', file)).toString('base64')})`);
  return fontCss;
}

function cellHtml(value: ReportCell, column: ReportColumn, tag: 'td' | 'th'): string {
  const text = escapeHtml(String(value));
  const inner = column.type === 'text' ? text : `<span class="ltr">${text}</span>`;
  return tag === 'th' ? `<th scope="row">${inner}</th>` : `<td>${inner}</td>`;
}

export interface HtmlInstitution {
  name: string | null;
  /** A data URL (PNG / JPEG) or null. */
  logo: string | null;
}

export function reportToHtml(view: ReportView, institution: HtmlInstitution): string {
  const header = reportHeaderLines(view, institution.name);
  const notes = [...(view.partial ? [PARTIAL_PERIOD_NOTE(view.asOf)] : []), ...view.notes];
  // Bar charts after the first table (2026-12-15) – the same as the screen: one color, the value written by each bar.
  const charts = view.charts.length
    ? `<div class="charts">${view.charts
        .map((c) => {
          const max = Math.max(0, ...c.rows.map((r) => r.value));
          const rows = c.rows.length
            ? c.rows
                .map(
                  (r) =>
                    `<div class="bar-row"><span class="bar-label">${escapeHtml(r.label)}</span><span class="bar-track"><span class="bar" style="width:${max > 0 ? Math.max(1, (r.value / max) * 100).toFixed(1) : 1}%"></span></span><span class="bar-value">${escapeHtml(r.text)}</span></div>`,
                )
                .join('')
            : `<p class="empty">${escapeHtml(c.emptyText)}</p>`;
          return `<figure><figcaption>${escapeHtml(c.title)}</figcaption>${rows}</figure>`;
        })
        .join('')}</div>`
    : '';
  const tables = view.tables
    .map((t, index) => {
      const body =
        t.rows.length === 0
          ? `<p class="empty">${escapeHtml(t.emptyText)}</p>`
          : `<table>
  <thead><tr>${t.columns.map((c) => `<th scope="col">${escapeHtml(c.label)}</th>`).join('')}</tr></thead>
  <tbody>${t.rows.map((r) => `<tr>${r.map((v, i) => cellHtml(v, t.columns[i]!, i === 0 ? 'th' : 'td')).join('')}</tr>`).join('\n')}</tbody>
  ${t.totals ? `<tfoot><tr>${t.totals.map((v, i) => (i === 0 ? `<th scope="row">${escapeHtml(String(v))}</th>` : `<td>${v === '' ? '' : `<span class="ltr">${escapeHtml(String(v))}</span>`}</td>`)).join('')}</tr></tfoot>` : ''}
</table>`;
      return `<section><h3>${escapeHtml(t.title)}</h3>${body}</section>${index === 0 ? charts : ''}`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<title>${escapeHtml(view.title)}</title>
<style>
${heeboCss()}
@page { size: A4 portrait; margin: 14mm 12mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'Heebo Variable', Arial, sans-serif; color: #0f1d33; font-size: 10.5pt; }
.ltr { direction: ltr; unicode-bidi: isolate; white-space: nowrap; }
header { border-bottom: 2px solid #1b3354; padding-bottom: 8pt; margin-bottom: 10pt; }
.brands { display: flex; justify-content: space-between; align-items: center; gap: 12pt; margin-bottom: 10pt; }
.brand { display: flex; align-items: center; gap: 8pt; min-height: 40pt; font-weight: 600; font-size: 12pt; }
.brand img { height: 40pt; width: auto; max-width: 120pt; object-fit: contain; border-radius: 8pt; }
.brand img.app { height: 9.5mm; width: auto; max-width: none; border-radius: 0; }
.details { text-align: center; }
h2 { margin: 0 0 3pt; font-size: 17pt; }
.line { margin: 1pt 0; }
.produced { color: #475569; font-size: 9.5pt; }
.warning { margin: 4pt 0; color: #b91c1c; font-weight: 700; }
ul { margin: 0 0 10pt; padding-inline-start: 14pt; }
section { margin-bottom: 12pt; }
h3 { margin: 0 0 4pt; font-size: 12.5pt; break-after: avoid; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { text-align: start; padding: 3pt 4pt; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
thead th { border-bottom: 2px solid #c7d2e0; font-size: 9.5pt; color: #334155; }
tbody th { font-weight: 600; }
tfoot th, tfoot td { font-weight: 700; border-top: 2px solid #94a3b8; border-bottom: 0; }
.empty { background: #f1f5f9; padding: 6pt; }
.charts { display: grid; grid-template-columns: 1fr 1fr; gap: 10pt 16pt; margin-bottom: 12pt; }
figure { margin: 0; break-inside: avoid; }
figcaption { font-weight: 700; font-size: 11pt; margin-bottom: 4pt; }
.bar-row { display: grid; grid-template-columns: 30mm 1fr auto; align-items: center; gap: 4pt; margin: 2pt 0; font-size: 9.5pt; }
.bar-label { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.bar-track { display: block; }
.bar { display: block; height: 7pt; background: #0f766e; border-radius: 0 0 0 0; border-start-end-radius: 3pt; border-end-end-radius: 3pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.bar-value { font-weight: 600; white-space: nowrap; }
</style>
</head>
<body>
<header>
  <div class="brands">
    <div class="brand">${institution.logo ? `<img src="${escapeHtml(institution.logo)}" alt="">` : ''}${header.institution ? `<span>${escapeHtml(header.institution)}</span>` : ''}</div>
    <div class="brand"><img class="app" src="data:image/svg+xml;base64,${WHEELIT_LOGO_SVG_BASE64}" alt="${REPORT_APP_NAME}"></div>
  </div>
  <div class="details">
    <h2>${escapeHtml(view.title)}</h2>
    ${view.includesNames ? `<p class="warning">${REPORT_NAMES_WARNING}</p>` : ''}
    <p class="line">${escapeHtml(header.period)}</p>
    <p class="line">${escapeHtml(header.department)}</p>
    <p class="line produced">${escapeHtml(header.produced)}</p>
  </div>
</header>
${notes.length ? `<ul>${notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>` : ''}
${tables}
</body>
</html>`;
}

/** "עמוד N מתוך M" at the bottom of every page (Chrome fills the page numbers). */
export const PDF_FOOTER = `<div dir="rtl" style="width:100%;text-align:center;font-family:Arial,sans-serif;font-size:8.5pt;color:#475569;">עמוד <span class="pageNumber"></span> מתוך <span class="totalPages"></span></div>`;
