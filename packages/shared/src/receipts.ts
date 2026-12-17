import { z } from 'zod';
import { noteField } from './assignments.ts';
import { receiptFileField } from './receipt-scan.ts';
import { formatAssetCode } from './rules.ts';

/**
 * "הוספת כיסאות" (2026-12-07 – replaces receiving from an order; the institution orders in its own
 * system): one or more models, each with a size, a quantity and optional serial numbers, into one
 * storage room, on a date (today by default – earlier or later allowed), with an optional note.
 * Filled by hand or from a scanned order document ("סריקת קובץ ההזמנה", which is then kept with it);
 * a CSV list is the third way (csv-import.ts). Every chair gets its own code and barcode token;
 * acquisition date = the date chosen. A double click / resend never creates chairs twice
 * (`idempotencyKey`); an existing serial number needs a confirmation. Per line the person chooses
 * which waiting requests its chairs answer (`requestIds` → "התקבל", 2026-12-17); chairs left over tell
 * the others "כיסא מתאים התפנה" (one notice per model + size).
 */

/** At most this many chairs in one addition (a larger list: add in two parts, or import a CSV). */
export const MAX_CHAIRS_PER_ADDITION = 200;

export const DUPLICATE_SERIAL_CODE = 'duplicate_serial';

export const ADDITION_MESSAGES = {
  notFound: 'ההוספה לא נמצאה.',
  storageMissing: 'יש לבחור מחסן',
  date: 'יש להזין תאריך',
  nothing: 'יש להוסיף לפחות דגם אחד',
  tooMany: `אפשר להוסיף עד ${MAX_CHAIRS_PER_ADDITION} כיסאות בפעם אחת.`,
  quantity: `כמות בין 1 ל-${MAX_CHAIRS_PER_ADDITION}`,
  serialsTooMany: 'יותר מספרים סידוריים מכיסאות בשורה.',
  requestsTooMany: 'סומנו יותר בקשות ממספר הכיסאות.',
  modelMissing: 'יש לבחור דגם מהרשימה',
  sizeMissing: 'יש לבחור מידה מהרשימה',
} as const;

const isRealDate = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
};

/** Optional serial numbers, one per chair in order; empty ones become null (a chair without a number). */
const serialNumbers = z
  .array(z.string().trim().max(60, { error: 'מספר סידורי יכול להכיל עד 60 תווים' }))
  .max(MAX_CHAIRS_PER_ADDITION)
  .optional()
  .transform((v) => (v ?? []).map((s) => (s === '' ? null : s)));

/** Ids of waiting chair requests chosen for new chairs; none by default. */
export const requestIdsField = z
  .array(z.string().min(1))
  .max(500)
  .optional()
  .transform((v) => [...new Set(v ?? [])]);

export const additionLineSchema = z.object({
  modelId: z.string({ error: ADDITION_MESSAGES.modelMissing }).min(1, { error: ADDITION_MESSAGES.modelMissing }),
  seatSizeId: z.string({ error: ADDITION_MESSAGES.sizeMissing }).min(1, { error: ADDITION_MESSAGES.sizeMissing }),
  quantity: z.coerce
    .number({ error: ADDITION_MESSAGES.quantity })
    .int({ error: ADDITION_MESSAGES.quantity })
    .min(1, { error: ADDITION_MESSAGES.quantity })
    .max(MAX_CHAIRS_PER_ADDITION, { error: ADDITION_MESSAGES.tooMany }),
  /** "יצרן" (optional, 2026-12-08) – given to every chair of the line; "" → none. */
  manufacturer: z
    .string()
    .trim()
    .max(100, { error: 'שם היצרן יכול להכיל עד 100 תווים' })
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
  /** No longer in the screen (2026-12-08); still accepted from older clients. */
  serialNumbers,
  /** The waiting requests these chairs answer (same model + size; at most one per chair). */
  requestIds: requestIdsField,
});

/** POST /wheelchair-additions */
export const addChairsSchema = z
  .object({
    /** A new random key every time the screen opens; the same key = the same addition. */
    idempotencyKey: z.string().min(8).max(100),
    storageLocationId: z.string({ error: ADDITION_MESSAGES.storageMissing }).min(1, { error: ADDITION_MESSAGES.storageMissing }),
    /** The acquisition date of the chairs ("YYYY-MM-DD"; today by default, any real date allowed). */
    receivedOn: z.string({ error: ADDITION_MESSAGES.date }).refine(isRealDate, { error: ADDITION_MESSAGES.date }),
    note: noteField,
    lines: z.array(additionLineSchema).min(1, { error: ADDITION_MESSAGES.nothing }).max(50),
    allowDuplicateSerials: z.boolean().optional().default(false),
    /** "סריקת קובץ ההזמנה": the scanned order document, kept with the addition. */
    receiptFile: receiptFileField,
  })
  .superRefine((v, ctx) => {
    const total = v.lines.reduce((s, l) => s + l.quantity, 0);
    if (total > MAX_CHAIRS_PER_ADDITION) ctx.addIssue({ code: 'custom', path: ['lines'], message: ADDITION_MESSAGES.tooMany });
    v.lines.forEach((l, i) => {
      if (l.serialNumbers.length > l.quantity) ctx.addIssue({ code: 'custom', path: ['lines', i, 'serialNumbers'], message: ADDITION_MESSAGES.serialsTooMany });
      if (l.requestIds.length > l.quantity) ctx.addIssue({ code: 'custom', path: ['lines', i, 'requestIds'], message: ADDITION_MESSAGES.requestsTooMany });
    });
  });
export type AddChairsInput = z.input<typeof addChairsSchema>;

export interface AdditionChair {
  id: string;
  assetNumber: number;
  assetCode: string;
  serialNumber: string | null;
}

export interface ChairAdditionView {
  id: string;
  /** "הוספה 7" */
  additionNumber: number;
  storageLocationName: string;
  /** "YYYY-MM-DD" */
  receivedOn: string;
  note: string | null;
  createdBy: string;
  createdAt: string;
  lines: Array<{ id: string; modelName: string; seatSizeLabel: string; quantity: number; chairs: AdditionChair[] }>;
  totalChairs: number;
  /** Every chair of the addition, in code order (for "הדפסת ברקודים"). */
  chairIds: string[];
  /** The scanned order document kept with it, if any. */
  documentIds: string[];
  /** "סומנו 'התקבל': X בקשות" – the waiting requests chosen for these new chairs. */
  requestsReceived: number;
}

/**
 * Chair codes as short ranges: [5, 6, 7, 9] → "WC-5 – WC-7, WC-9" (consecutive numbers are joined).
 */
export function assetCodeRanges(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++;
    parts.push(j === i ? formatAssetCode(sorted[i]!) : `${formatAssetCode(sorted[i]!)} – ${formatAssetCode(sorted[j]!)}`);
    i = j + 1;
  }
  return parts.join(', ');
}

/** The line in the summary of "הוספת כיסאות" (2026-12-08): 'סומנו "התקבל": 2 בקשות'. Null when none. */
export function requestsReceivedText(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? 'סומנה "התקבל": בקשה אחת' : `סומנו "התקבל": ${count} בקשות`;
}
