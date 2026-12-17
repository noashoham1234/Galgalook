import { z } from 'zod';
import { requestIdsField } from './receipts.ts';
import { noteField } from './assignments.ts';
import { formatSeatSize } from './rules.ts';

/**
 * CSV import (Phase 5e; orders removed 2026-12-07): chairs (a list, e.g. from Excel) added to the
 * inventory – one of the three ways of "הוספת כיסאות". The file is read in the browser; rows are matched to the catalog here
 * (pure); the server checks every row again. No supplier API is pretended – only files.
 */

// ---------- Reading a CSV file ----------

/**
 * Splits CSV text into rows of cells: the separator is guessed from the first line (comma,
 * semicolon or tab – Excel uses ";" in some regions), quotes ("a, b" and "") are understood, a BOM is
 * dropped, empty lines are skipped.
 */
export function parseCsv(text: string): string[][] {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const counts = { ',': 0, ';': 0, '\t': 0 } as Record<string, number>;
  let inQuotes = false;
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch in counts) counts[ch]!++;
  }
  const sep = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[1] ?? 0) > 0 ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0]![0] : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim())) rows.push(row.map((c) => c.trim()));
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row.map((c) => c.trim()));
  return rows;
}

/**
 * Bytes of a file → text: UTF-8 when it is valid UTF-8 (with or without a BOM), otherwise Windows-1255
 * (Hebrew Excel's "CSV" on older Windows).
 */
export function decodeCsvBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1255').decode(bytes);
  }
}

// ---------- Matching to the catalog ----------

export interface ImportCatalog {
  models: ReadonlyArray<{ id: string; name: string; active: boolean }>;
  seatSizes: ReadonlyArray<{ id: string; widthCm: number; depthCm: number; active: boolean }>;
  locations?: ReadonlyArray<{ id: string; name: string; type: 'department' | 'storage'; active: boolean }>;
}

const norm = (v: string) => v.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/[׳']/g, "'").replace(/[״"]/g, '"').toLowerCase();

/** "45X40", "45x40", "45/40", "45*40", "45 על 40", "45-40" → the active seat size, or null. */
export function matchSeatSize(text: string, sizes: ImportCatalog['seatSizes']): string | null {
  const m = /^\s*(\d{2,3})\s*(?:x|X|×|\*|\/|-|על)\s*(\d{2,3})\s*$/.exec(text.trim());
  if (!m) return null;
  return sizes.find((s) => s.active && s.widthCm === Number(m[1]) && s.depthCm === Number(m[2]))?.id ?? null;
}

export function matchModel(text: string, models: ImportCatalog['models']): string | null {
  const wanted = norm(text);
  return models.find((m) => m.active && norm(m.name) === wanted)?.id ?? null;
}

export function matchStorage(text: string, locations: NonNullable<ImportCatalog['locations']>): string | null {
  const wanted = norm(text);
  return locations.find((l) => l.active && l.type === 'storage' && norm(l.name) === wanted)?.id ?? null;
}

/** "31/12/2025", "1/2/2024", "2025-12-31" → "YYYY-MM-DD", or null. */
export function parseImportDate(text: string): string | null {
  const t = text.trim();
  let y: number, mo: number, d: number;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else {
    m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(t);
    if (!m) return null;
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** Header words (Hebrew or English) → the column. */
const HEADERS = {
  model: ['דגם', 'model'],
  size: ['מידה', 'size', 'seat size'],
  storage: ['מחסן', 'storage'],
  manufacturer: ['יצרן', 'manufacturer'],
  // No "מספר סידורי" since 2026-12-08 (the field left the chair form): such a column is ignored.
  date: ['תאריך רכישה', 'תאריך', 'acquisition date', 'date'],
  notes: ['הערות', 'הערה', 'notes', 'note'],
} as const;
type Column = keyof typeof HEADERS;

function columnsOf(header: string[]): Partial<Record<Column, number>> {
  const found: Partial<Record<Column, number>> = {};
  header.forEach((h, i) => {
    const key = norm(h);
    for (const [col, words] of Object.entries(HEADERS) as Array<[Column, readonly string[]]>) {
      if (found[col] === undefined && words.some((w) => norm(w) === key)) found[col] = i;
    }
  });
  return found;
}

export const CSV_MESSAGES = {
  empty: 'הקובץ ריק או שאין בו שורות מתחת לכותרות.',
  missingColumns: (names: string[]) => `חסרות בקובץ עמודות: ${names.join(', ')}. אפשר להיעזר בקובץ לדוגמה.`,
  tooMany: (max: number) => `אפשר לייבא עד ${max} שורות בפעם אחת.`,
  model: (v: string) => (v ? `דגם לא מוכר: "${v}"` : 'חסר דגם'),
  size: (v: string) => (v ? `מידה לא מוכרת: "${v}" (למשל 45X40)` : 'חסרה מידה'),
  storage: (v: string) => (v ? `מחסן לא מוכר: "${v}"` : 'חסר מחסן'),
  date: (v: string) => `תאריך לא תקין: "${v}" (למשל 31/12/2025)`,
} as const;

/** A row that could not be used: its line number in the file (the header is line 1) and why. */
export interface CsvProblem {
  line: number;
  problems: string[];
}

// ---------- Chairs ----------

export const MAX_CHAIR_IMPORT_ROWS = 500;

/** One chair to create (ids already matched); `line` = its line in the file. */
export const importChairRowSchema = z.object({
  line: z.number().int().min(2),
  modelId: z.string().min(1),
  seatSizeId: z.string().min(1),
  storageLocationId: z.string().min(1),
  manufacturer: z.string().trim().max(80).nullable().optional().transform((v) => (v ? v : null)),
  serialNumber: z.string().trim().max(60).nullable().optional().transform((v) => (v ? v : null)),
  acquisitionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  notes: noteField,
});
export type ImportChairRow = z.input<typeof importChairRowSchema>;

/** POST /wheelchair-imports */
export const importChairsSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  rows: z.array(importChairRowSchema).min(1, { error: CSV_MESSAGES.empty }).max(MAX_CHAIR_IMPORT_ROWS, { error: CSV_MESSAGES.tooMany(MAX_CHAIR_IMPORT_ROWS) }),
  /** The same file was imported before – import again anyway. */
  allowRepeatFile: z.boolean().optional().default(false),
  /** A serial number that already exists (or twice in the file) – import anyway. */
  allowDuplicateSerials: z.boolean().optional().default(false),
  /** The waiting requests these chairs answer (2026-12-17) – matched to the rows by model + size. */
  requestIds: requestIdsField,
});
export type ImportChairsInput = z.input<typeof importChairsSchema>;

export const REPEAT_FILE_CODE = 'repeat_file';

/**
 * Chairs from a CSV with the columns דגם, מידה, מחסן (required) and יצרן, מספר סידורי, תאריך רכישה,
 * הערות (optional). Rows with a problem are listed and not imported.
 */
export function readChairsCsv(rows: string[][], catalog: Required<ImportCatalog>): { chairs: ImportChairRow[]; problems: CsvProblem[]; error: string | null } {
  if (rows.length < 2) return { chairs: [], problems: [], error: CSV_MESSAGES.empty };
  const cols = columnsOf(rows[0]!);
  const missing = (['model', 'size', 'storage'] as const).filter((c) => cols[c] === undefined).map((c) => HEADERS[c][0]);
  if (missing.length) return { chairs: [], problems: [], error: CSV_MESSAGES.missingColumns(missing) };
  if (rows.length - 1 > MAX_CHAIR_IMPORT_ROWS) return { chairs: [], problems: [], error: CSV_MESSAGES.tooMany(MAX_CHAIR_IMPORT_ROWS) };
  const chairs: ImportChairRow[] = [];
  const problems: CsvProblem[] = [];
  rows.slice(1).forEach((row, i) => {
    const line = i + 2;
    const cell = (c: Column) => (cols[c] === undefined ? '' : (row[cols[c]!] ?? ''));
    const issues: string[] = [];
    const modelId = matchModel(cell('model'), catalog.models);
    if (!modelId) issues.push(CSV_MESSAGES.model(cell('model')));
    const seatSizeId = matchSeatSize(cell('size'), catalog.seatSizes);
    if (!seatSizeId) issues.push(CSV_MESSAGES.size(cell('size')));
    const storageLocationId = matchStorage(cell('storage'), catalog.locations);
    if (!storageLocationId) issues.push(CSV_MESSAGES.storage(cell('storage')));
    const dateText = cell('date');
    const acquisitionDate = dateText ? parseImportDate(dateText) : null;
    if (dateText && !acquisitionDate) issues.push(CSV_MESSAGES.date(dateText));
    if (issues.length) return void problems.push({ line, problems: issues });
    chairs.push({
      line,
      modelId: modelId!,
      seatSizeId: seatSizeId!,
      storageLocationId: storageLocationId!,
      manufacturer: cell('manufacturer') || null,
      serialNumber: null,
      acquisitionDate,
      notes: cell('notes') || null,
    });
  });
  return { chairs, problems, error: null };
}

/** The result of a chairs import. */
export interface ChairImportResult {
  importNumber: number;
  /** Ordered requests of the same model + size marked "התקבל" by these new chairs (2026-12-08). */
  requestsReceived: number;
  chairs: Array<{ id: string; assetNumber: number; assetCode: string; line: number }>;
}

/** "TIS · 45X40" for the preview. */
export const importLineLabel = (modelName: string, size: { widthCm: number; depthCm: number }) => `${modelName} · ${formatSeatSize(size)}`;

/** The sample files (served by the web app). */
export const CSV_SAMPLES = {
  chairs: '/samples/chairs-sample.csv',
} as const;
