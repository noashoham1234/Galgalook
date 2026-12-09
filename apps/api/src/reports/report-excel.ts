import { PARTIAL_PERIOD_NOTE, reportHeaderLines, type ReportCell, type ReportColumn, type ReportView } from '@galgalook/shared';
import writeExcelFile from 'write-excel-file/node';
import type { CellObject, Row } from 'write-excel-file/node';

/**
 * The report as an Excel file (Phase 6b): one right-to-left sheet "דוח" – the header lines
 * (institution, report, period, department, produced at / by), the notes, then every table with
 * its title, a bold header row and the "סה״כ" row. Numbers are numbers, dates are real dates
 * (DD/MM/YYYY), chair codes are text. Decorator-free.
 */

/** Style properties of a cell (font, fill, borders, alignment) – see the write-excel-file README. */
type Style = Record<string, unknown>;

const HEADER_FILL = '#E6EDF5';
const BORDER = '#1B3354';

function dateValue(text: string): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  return m ? new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]))) : null;
}

function cell(value: ReportCell, column: ReportColumn, extra: Style = {}): CellObject {
  if (column.type === 'number' && typeof value === 'number') return { value, type: Number, align: 'right', ...extra } as CellObject;
  if (column.type === 'date' && typeof value === 'string') {
    const date = dateValue(value);
    if (date) return { value: date, type: Date, format: 'dd/mm/yyyy', align: 'right', ...extra } as CellObject;
  }
  // Codes stay text ("WC-12"); Excel must not guess a number or a date.
  return { value: String(value), type: String, format: column.type === 'code' ? '@' : undefined, ...extra } as CellObject;
}

const line = (text: string, extra: Style = {}): Row => [{ value: text, type: String, ...extra } as CellObject];

export async function reportToExcel(view: ReportView, institutionName: string | null): Promise<Buffer> {
  const header = reportHeaderLines(view, institutionName);
  const rows: Row[] = [];
  if (header.institution) rows.push(line(header.institution, { fontWeight: 'bold', fontSize: 13 }));
  rows.push(line(view.title, { fontWeight: 'bold', fontSize: 16 }));
  rows.push(line(header.period));
  rows.push(line(header.department));
  rows.push(line(header.produced, { textColor: '#475569' }));
  const notes = [...(view.partial ? [PARTIAL_PERIOD_NOTE(view.asOf)] : []), ...view.notes];
  for (const note of notes) rows.push(line(`• ${note}`));

  let widest = 1;
  const widths: number[] = [];
  for (const table of view.tables) {
    rows.push([null]);
    rows.push(line(table.title, { fontWeight: 'bold', fontSize: 13 }));
    if (table.rows.length === 0) {
      rows.push(line(table.emptyText, { fontStyle: 'italic' }));
      continue;
    }
    widest = Math.max(widest, table.columns.length);
    rows.push(table.columns.map((c) => ({ value: c.label, type: String, fontWeight: 'bold', backgroundColor: HEADER_FILL, bottomBorderStyle: 'thin', bottomBorderColor: BORDER, wrap: true }) as CellObject));
    for (const r of table.rows) rows.push(r.map((v, i) => cell(v, table.columns[i]!)));
    if (table.totals) rows.push(table.totals.map((v, i) => cell(v, table.columns[i]!, { fontWeight: 'bold', topBorderStyle: 'thin', topBorderColor: BORDER })));
    table.columns.forEach((c, i) => {
      const longest = Math.max(c.label.length, ...table.rows.map((r) => String(r[i] ?? '').length));
      widths[i] = Math.max(widths[i] ?? 0, Math.min(40, Math.max(8, longest + 2)));
    });
  }

  return writeExcelFile(rows, {
    sheet: 'דוח',
    rightToLeft: true,
    columns: Array.from({ length: widest }, (_, i) => ({ width: widths[i] ?? 12 })),
  }).toBuffer();
}
