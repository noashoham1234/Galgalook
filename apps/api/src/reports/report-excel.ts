import { PARTIAL_PERIOD_NOTE, REPORT_APP_NAME, REPORT_NAMES_WARNING, reportHeaderLines, type ReportCell, type ReportColumn, type ReportView } from '@galgalook/shared';
import { APP_LOGO_PNG_BASE64, APP_LOGO_SIZE } from './app-logo.ts';
import { fitTo, imageSize } from './image-size.ts';
import writeExcelFile from 'write-excel-file/node';
import type { CellObject, Row } from 'write-excel-file/node';

/**
 * The report as an Excel file (Phase 6b): one right-to-left sheet "דוח" – the institution's logo and
 * name on the right and Wheelit's on the left (user, 2026-12-09), the header lines (report, period,
 * department, produced at / by, the warning of a report with patient names), the notes, then every table with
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

export interface ExcelInstitution {
  name: string | null;
  logo: { bytes: Uint8Array; mime: string } | null;
}

const LOGO_HEIGHT = 44;
/** The Wheelit logo is smaller than the institution's (user, 2026-12-15), centered in the logo row. */
const APP_LOGO_HEIGHT = 36;

export async function reportToExcel(view: ReportView, institution: ExcelInstitution): Promise<Buffer> {
  const header = reportHeaderLines(view, institution.name);
  const body: Row[] = [];
  let widest = 2;
  const widths: number[] = [];
  for (const table of view.tables) {
    body.push([null]);
    body.push(line(table.title, { fontWeight: 'bold', fontSize: 13 }));
    if (table.rows.length === 0) {
      body.push(line(table.emptyText, { fontStyle: 'italic' }));
      continue;
    }
    widest = Math.max(widest, table.columns.length);
    body.push(table.columns.map((c) => ({ value: c.label, type: String, fontWeight: 'bold', backgroundColor: HEADER_FILL, bottomBorderStyle: 'thin', bottomBorderColor: BORDER, wrap: true }) as CellObject));
    for (const r of table.rows) body.push(r.map((v, i) => cell(v, table.columns[i]!)));
    if (table.totals) body.push(table.totals.map((v, i) => cell(v, table.columns[i]!, { fontWeight: 'bold', topBorderStyle: 'thin', topBorderColor: BORDER })));
    table.columns.forEach((c, i) => {
      const longest = Math.max(c.label.length, ...table.rows.map((r) => String(r[i] ?? '').length));
      widths[i] = Math.max(widths[i] ?? 0, Math.min(40, Math.max(8, longest + 2)));
    });
  }

  // Row 1: the logos (institution on the right = column A, the Wheelit logo – icon + word, 2026-12-15 – on
  // the left = the last column); row 2: the institution's name under its logo. Then the header lines and the notes.
  const last = widest;
  const nameRow: Row = Array.from({ length: last }, () => null);
  if (header.institution) nameRow[0] = { value: header.institution, type: String, fontWeight: 'bold', fontSize: 13 } as CellObject;
  const rows: Row[] = [[{ value: '', type: String, height: LOGO_HEIGHT } as CellObject], nameRow];
  // The report's name and details centered across the width of the tables (user, 2026-12-09).
  const centered = { columnSpan: last, align: 'center' };
  rows.push(line(view.title, { fontWeight: 'bold', fontSize: 16, ...centered }));
  if (view.includesNames) rows.push(line(REPORT_NAMES_WARNING, { fontWeight: 'bold', textColor: '#B91C1C', ...centered }));
  rows.push(line(header.period, centered));
  rows.push(line(header.department, centered));
  rows.push(line(header.produced, { textColor: '#475569', ...centered }));
  const notes = [...(view.partial ? [PARTIAL_PERIOD_NOTE(view.asOf)] : []), ...view.notes];
  for (const note of notes) rows.push(line(`• ${note}`));
  rows.push(...body);

  const images = [];
  const instSize = institution.logo ? imageSize(institution.logo.bytes) : null;
  if (institution.logo && instSize) {
    images.push({ content: Buffer.from(institution.logo.bytes), contentType: institution.logo.mime, ...fitTo(instSize, LOGO_HEIGHT, 160), dpi: 96, anchor: { row: 1, column: 1 }, offsetX: 4, offsetY: 4, title: 'לוגו המוסד' });
  }
  images.push({ content: Buffer.from(APP_LOGO_PNG_BASE64, 'base64'), contentType: 'image/png', ...fitTo(APP_LOGO_SIZE, APP_LOGO_HEIGHT, 200), dpi: 96, anchor: { row: 1, column: last }, offsetX: 4, offsetY: 4 + (LOGO_HEIGHT - APP_LOGO_HEIGHT) / 2, title: REPORT_APP_NAME });

  return writeExcelFile(rows, {
    sheet: 'דוח',
    rightToLeft: true,
    columns: Array.from({ length: widest }, (_, i) => ({ width: widths[i] ?? 12 })),
    images,
  }).toBuffer();
}
