import { z } from 'zod';
import { noteField } from './assignments.ts';
import { receiptFileField } from './receipt-scan.ts';
import { formatAssetCode } from './rules.ts';

/**
 * Receiving chairs ("קליטה", Phase 5b, plan approved 2026-12-03): chairs that arrived – from an
 * order (one or more of its lines) or without an order ("תרומה" / "אחר") – go into one storage room.
 * Every chair gets its own code and barcode token; acquisition date = the receiving date; no
 * manufacturer (since 2026-12-06 – added in the chair's edit form). A double click or a resent request never creates
 * chairs twice (`idempotencyKey`). Receiving more than ordered and an existing serial number need a
 * confirmation (409 with a code; resend with `allowOverReceive` / `allowDuplicateSerials`).
 * A request linked to the order stays "הוזמן"; its requester gets "הכיסא שהוזמן הגיע".
 */

export const RECEIPT_SOURCES = ['order', 'donation', 'other'] as const;
export type ReceiptSource = (typeof RECEIPT_SOURCES)[number];
export const RECEIPT_SOURCE_LABELS: Record<ReceiptSource, string> = { order: 'מהזמנה', donation: 'תרומה', other: 'אחר' };

/** At most this many chairs in one receiving (larger deliveries: receive in two parts). */
export const MAX_CHAIRS_PER_RECEIPT = 200;

export const OVER_RECEIVE_CODE = 'over_received';
export const DUPLICATE_SERIAL_CODE = 'duplicate_serial';

export const RECEIPT_MESSAGES = {
  notFound: 'הקליטה לא נמצאה.',
  storageMissing: 'יש לבחור מחסן',
  date: 'יש להזין תאריך קליטה',
  nothing: 'יש להזין כמה כיסאות הגיעו (לפחות שורה אחת)',
  tooMany: `אפשר לקלוט עד ${MAX_CHAIRS_PER_RECEIPT} כיסאות בפעם אחת. אפשר לקלוט את השאר בקליטה נוספת.`,
  quantity: `כמות בין 0 ל-${MAX_CHAIRS_PER_RECEIPT}`,
  quantityRequired: `כמות בין 1 ל-${MAX_CHAIRS_PER_RECEIPT}`,
  noteForOther: 'במקור "אחר" יש לכתוב מאיפה הגיעו הכיסאות',
  lineNotInOrder: 'שורה שלא שייכת להזמנה הזו.',
  orderCancelled: 'אי אפשר לקלוט כיסאות להזמנה שבוטלה.',
  serialsTooMany: 'יותר מספרים סידוריים מכיסאות בשורה.',
  modelMissing: 'יש לבחור דגם מהרשימה',
  sizeMissing: 'יש לבחור מידה מהרשימה',
} as const;

const quantity = (min: 0 | 1) =>
  z.coerce
    .number({ error: min ? RECEIPT_MESSAGES.quantityRequired : RECEIPT_MESSAGES.quantity })
    .int({ error: min ? RECEIPT_MESSAGES.quantityRequired : RECEIPT_MESSAGES.quantity })
    .min(min, { error: min ? RECEIPT_MESSAGES.quantityRequired : RECEIPT_MESSAGES.quantity })
    .max(MAX_CHAIRS_PER_RECEIPT, { error: RECEIPT_MESSAGES.tooMany });

/** Optional serial numbers, one per chair in order; empty ones are dropped later (a chair without a number). */
const serialNumbers = z
  .array(z.string().trim().max(60, { error: 'מספר סידורי יכול להכיל עד 60 תווים' }))
  .max(MAX_CHAIRS_PER_RECEIPT)
  .optional()
  .transform((v) => (v ?? []).map((s) => (s === '' ? null : s)));

const isRealDate = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
};

const common = {
  /** A new random key every time the dialog opens; the same key = the same receiving. */
  idempotencyKey: z.string().min(8).max(100),
  storageLocationId: z.string({ error: RECEIPT_MESSAGES.storageMissing }).min(1, { error: RECEIPT_MESSAGES.storageMissing }),
  receivedOn: z.string({ error: RECEIPT_MESSAGES.date }).refine(isRealDate, { error: RECEIPT_MESSAGES.date }),
  note: noteField,
  allowDuplicateSerials: z.boolean().optional().default(false),
  /** "צילום קבלה" (5c): the delivery note / receipt read for this receiving, kept with it. */
  receiptFile: receiptFileField,
};

export const receiveFromOrderSchema = z
  .object({
    ...common,
    source: z.literal('order'),
    orderId: z.string().min(1),
    lines: z
      .array(z.object({ orderLineId: z.string().min(1), quantity: quantity(0), serialNumbers }))
      .min(1, { error: RECEIPT_MESSAGES.nothing })
      .max(50),
    allowOverReceive: z.boolean().optional().default(false),
  })
  .superRefine((v, ctx) => {
    const total = v.lines.reduce((s, l) => s + l.quantity, 0);
    if (total === 0) ctx.addIssue({ code: 'custom', path: ['lines'], message: RECEIPT_MESSAGES.nothing });
    if (total > MAX_CHAIRS_PER_RECEIPT) ctx.addIssue({ code: 'custom', path: ['lines'], message: RECEIPT_MESSAGES.tooMany });
    v.lines.forEach((l, i) => {
      if (l.serialNumbers.length > l.quantity) ctx.addIssue({ code: 'custom', path: ['lines', i, 'serialNumbers'], message: RECEIPT_MESSAGES.serialsTooMany });
    });
  });

export const receiveWithoutOrderSchema = z
  .object({
    ...common,
    source: z.enum(['donation', 'other']),
    modelId: z.string({ error: RECEIPT_MESSAGES.modelMissing }).min(1, { error: RECEIPT_MESSAGES.modelMissing }),
    seatSizeId: z.string({ error: RECEIPT_MESSAGES.sizeMissing }).min(1, { error: RECEIPT_MESSAGES.sizeMissing }),
    quantity: quantity(1),
    serialNumbers,
  })
  .superRefine((v, ctx) => {
    // (No "יצרן" here since 2026-12-06 – it is added in the chair's edit form if needed.)
    if (v.source === 'other' && !v.note) ctx.addIssue({ code: 'custom', path: ['note'], message: RECEIPT_MESSAGES.noteForOther });
    if (v.serialNumbers.length > v.quantity) ctx.addIssue({ code: 'custom', path: ['serialNumbers'], message: RECEIPT_MESSAGES.serialsTooMany });
  });

/** POST /receipts */
export const receiveSchema = z.union([receiveFromOrderSchema, receiveWithoutOrderSchema]);
export type ReceiveFromOrderInput = z.input<typeof receiveFromOrderSchema>;
export type ReceiveWithoutOrderInput = z.input<typeof receiveWithoutOrderSchema>;
export type ReceiveInput = z.input<typeof receiveSchema>;

export interface ReceiptChair {
  id: string;
  assetNumber: number;
  assetCode: string;
  serialNumber: string | null;
}

export interface ReceiptView {
  id: string;
  /** "קליטה 7" */
  receiptNumber: number;
  source: ReceiptSource;
  order: { id: string; orderNumber: number; supplierName: string } | null;
  storageLocationName: string;
  /** "YYYY-MM-DD" */
  receivedOn: string;
  note: string | null;
  createdBy: string;
  createdAt: string;
  lines: Array<{
    id: string;
    orderLineId: string | null;
    modelName: string;
    seatSizeLabel: string;
    quantity: number;
    chairs: ReceiptChair[];
  }>;
  totalChairs: number;
  /** Every chair of the receiving, in code order (for "הדפסת ברקודים"). */
  chairIds: string[];
  /** Requesters told "הכיסא שהוזמן הגיע". */
  requestsNotified: number;
  /** Receipt files kept with this receiving (5c). */
  documentIds: string[];
}

/** A summary of a receiving on the order page. */
export interface OrderReceiptSummary {
  id: string;
  receiptNumber: number;
  receivedOn: string;
  totalChairs: number;
  storageLocationName: string;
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

/** How many chairs of each order line are still missing (never negative). */
export function remainingOnLine(line: { quantity: number; received: number }): number {
  return Math.max(0, line.quantity - line.received);
}

/** The lines that would receive more than ordered (for the warning before saving). */
export function overReceivedLines<T extends { orderLineId: string; quantity: number }>(
  lines: readonly T[],
  orderLines: ReadonlyArray<{ id: string; quantity: number; received: number }>,
): Array<T & { remaining: number }> {
  return lines.flatMap((l) => {
    const o = orderLines.find((x) => x.id === l.orderLineId);
    if (!o || l.quantity === 0) return [];
    const remaining = remainingOnLine(o);
    return l.quantity > remaining ? [{ ...l, remaining }] : [];
  });
}
