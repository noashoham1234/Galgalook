import { z } from 'zod';
import { noteField } from './assignments.ts';

/**
 * Stocktake ("ספירת מלאי", Phase 5d, plan approved 2026-12-03). The physio manager or management
 * opens a stocktake for one department, one storage room or the whole institution; everyone who
 * counts (physiotherapists too) scans barcodes on a phone or ticks a list on a computer. The list of
 * chairs expected there is fixed when it is opened. Result per chair: נמצא במקום · נמצא במקום אחר ·
 * לא נסרק – לבדיקה (NEVER marked missing automatically – no chair is changed) · ברקוד לא מוכר.
 * Closing keeps the summary in the stocktake history.
 */

export const STOCKTAKE_RESULTS = ['here', 'elsewhere', 'not_counted', 'unknown'] as const;
export type StocktakeResult = (typeof STOCKTAKE_RESULTS)[number];

export const STOCKTAKE_RESULT_LABELS: Record<StocktakeResult, string> = {
  here: 'נמצא במקום',
  elsewhere: 'נמצא במקום אחר',
  not_counted: 'לא נסרק – לבדיקה',
  unknown: 'ברקוד לא מוכר',
};

export const STOCKTAKE_MESSAGES = {
  notFound: 'הספירה לא נמצאה.',
  closed: 'הספירה כבר נסגרה.',
  alreadyOpen: 'כבר יש ספירה פתוחה למקום הזה.',
  placeMissing: 'יש לבחור מקום',
  countPlaceMissing: 'יש לבחור איפה סופרים עכשיו',
  placeOutside: 'המקום לא שייך לספירה הזו.',
  nothingToCount: 'יש לסרוק ברקוד או להזין קוד כיסא',
  codeNotFound: 'אין כיסא עם הקוד הזה.',
  notExpected: 'אפשר לבטל סימון רק של כיסא מהרשימה.',
} as const;

/** The derived result of one row. */
export function stocktakeResult(row: { wheelchairId: string | null; expectedLocationId: string | null; foundLocationId: string | null }): StocktakeResult {
  if (!row.wheelchairId) return 'unknown';
  if (!row.foundLocationId) return 'not_counted';
  return row.foundLocationId === row.expectedLocationId ? 'here' : 'elsewhere';
}

/** POST /stocktakes – `locationId` null = the whole institution (a department's location or a storage room). */
export const openStocktakeSchema = z.object({
  locationId: z.string().nullable(),
  note: noteField,
});
export type OpenStocktakeInput = z.input<typeof openStocktakeSchema>;

/**
 * POST /stocktakes/:id/count – one of: the scanned text (any barcode / QR), a typed chair code
 * ("WC-5", "5"), or a chair id (a tick in the list). `locationId` = where counting now – required in
 * a whole-institution stocktake, otherwise the stocktake's place.
 */
export const countStocktakeSchema = z
  .object({
    scannedText: z.string().trim().min(1).max(500).optional(),
    code: z.string().trim().min(1).max(30).optional(),
    wheelchairId: z.string().min(1).optional(),
    locationId: z.string().min(1).nullable().optional(),
  })
  .refine((v) => [v.scannedText, v.code, v.wheelchairId].filter((x) => x !== undefined).length === 1, { error: STOCKTAKE_MESSAGES.nothingToCount });
export type CountStocktakeInput = z.input<typeof countStocktakeSchema>;

/** POST /stocktakes/:id/uncount – removes the tick of an expected chair. */
export const uncountStocktakeSchema = z.object({ wheelchairId: z.string().min(1) });

/** POST /stocktakes/:id/close */
export const closeStocktakeSchema = z.object({ note: noteField });

export interface StocktakeSummary {
  here: number;
  elsewhere: number;
  notCounted: number;
  unknown: number;
  /** Chairs expected in the place(s) when it was opened. */
  expected: number;
}

export interface StocktakeListItem {
  id: string;
  /** "ספירה 3" */
  stocktakeNumber: number;
  /** null = the whole institution. */
  place: { id: string; name: string; type: 'department' | 'storage'; color: string } | null;
  openedAt: string;
  openedBy: string;
  closedAt: string | null;
  closedBy: string | null;
  note: string | null;
  closeNote: string | null;
  summary: StocktakeSummary;
}

export interface StocktakeItemView {
  id: string;
  result: StocktakeResult;
  /** null for an unknown barcode. */
  chair: { id: string; assetCode: string; modelName: string; seatSizeLabel: string } | null;
  /** Where the system expected it when the stocktake was opened (null = not expected in this stocktake). */
  expectedPlace: string | null;
  /** Where it was counted (null = not counted yet). */
  foundPlace: string | null;
  /** An unknown barcode: the text that was read. */
  scannedText: string | null;
  countedAt: string | null;
  countedBy: string | null;
  /**
   * Where the system says the chair is NOW (2026-12-08 – to find chairs that were not scanned or were
   * found elsewhere): its patient (name + department) or "פנוי" in a storage room, and its last move.
   * Filled on the stocktake page (not in the answer of one count).
   */
  system?: StocktakeChairWhereabouts | null;
}

export interface StocktakeChairWhereabouts {
  /** The patient the chair is assigned to now. */
  patient: { id: string; displayName: string; departmentName: string } | null;
  /** The derived place now: the patient's department or the storage room (null = retired). */
  placeName: string | null;
  lastMove: { at: string; toName: string; reason: string | null } | null;
}

/** "של כהן דנה · מחלקת ספיר" / "פנוי במחסן מבואה" / "הוצא משימוש". */
export function whereaboutsText(w: StocktakeChairWhereabouts): string {
  if (w.patient) return `של ${w.patient.displayName} · מחלקת ${w.patient.departmentName}`;
  return w.placeName ? `פנוי ב${w.placeName}` : 'הוצא משימוש';
}

export interface StocktakeDetail extends StocktakeListItem {
  items: StocktakeItemView[];
}

/** The answer of one count: the row as it is now, and whether this scan was a repeat. */
export interface StocktakeCountResult {
  item: StocktakeItemView;
  /** The same chair was already counted in this place (nothing changed). */
  repeat: boolean;
  summary: StocktakeSummary;
}

/** "ספירה 3 · מחסן מבואה" / "ספירה 3 · כל המוסד" */
export const stocktakeTitle = (s: Pick<StocktakeListItem, 'stocktakeNumber' | 'place'>): string =>
  `ספירה ${s.stocktakeNumber} · ${s.place ? s.place.name : 'כל המוסד'}`;

/** One line for a count's result on the scanning screen. */
export function countResultText(r: StocktakeCountResult): string {
  const code = r.item.chair?.assetCode;
  if (r.item.result === 'unknown') return 'ברקוד לא מוכר – נרשם לבדיקה';
  if (r.repeat) return `${code} כבר נספר`;
  if (r.item.result === 'here') return `${code} – נמצא במקום`;
  return r.item.expectedPlace ? `${code} – נמצא במקום אחר (לפי המערכת: ${r.item.expectedPlace})` : `${code} – נמצא במקום אחר`;
}
