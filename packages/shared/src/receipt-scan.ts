import { z } from 'zod';

/**
 * "צילום קבלה" (Phase 5c, plan approved 2026-12-03): a photo or PDF of a supplier's receipt is
 * read by an external service (Claude, only when an API key is set on the server) and becomes a
 * SUGGESTION for the order / receiving form – checked and corrected by a person, nothing is saved
 * before "שמירה" / "קליטה". The file is kept with the order (or the receiving). Receipts hold no
 * patient data; the screen asks to photograph the receipt only.
 */

export const RECEIPT_FILE_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;
export type ReceiptFileType = (typeof RECEIPT_FILE_TYPES)[number];

/** A photo is made smaller on the device first (long side, JPEG); a PDF is sent as it is. */
export const RECEIPT_FILE_LIMITS = {
  /** Bytes of a photo after shrinking (the device lowers the quality until it fits). */
  imageBytes: 3 * 1024 * 1024,
  /** Bytes of a PDF (the API body limit is 6 MB, base64 adds a third). */
  pdfBytes: 4 * 1024 * 1024,
  /** Long side of a photo after shrinking, in pixels (enough to read small print). */
  imageLongSide: 2000,
} as const;

export const RECEIPT_PRIVACY_NOTE = 'לצלם רק את הקבלה, בלי פרטי מטופלים. התמונה נשלחת לקריאה בשירות Claude של Anthropic.';

export const RECEIPT_SCAN_MESSAGES = {
  off: 'קריאת קבלות לא מופעלת בשרת. אפשר למלא ידנית.',
  badFile: 'אפשר להעלות תמונה (JPG / PNG) או PDF בלבד.',
  imageTooBig: 'התמונה גדולה מדי גם אחרי הקטנה. אפשר לצלם שוב מקרוב יותר.',
  pdfTooBig: 'קובץ ה-PDF גדול מ-4MB. אפשר לסרוק בפחות עמודים או לצלם את הקבלה.',
  failed: 'לא הצלחנו לקרוא את הקבלה. אפשר לנסות שוב או למלא ידנית.',
  nothing: 'לא מצאנו בקבלה כיסאות. אפשר למלא ידנית.',
} as const;

/** "data:<type>;base64,<data>" of one of the allowed types (the server checks the file signature too). */
export const receiptFileSchema = z
  .string()
  .regex(/^data:(image\/jpeg|image\/png|application\/pdf);base64,[A-Za-z0-9+/]+={0,2}$/, { error: RECEIPT_SCAN_MESSAGES.badFile });

/** POST /receipt-scans */
export const receiptScanSchema = z.object({ file: receiptFileSchema });

/** The optional receipt kept with an order or a receiving (missing / null = none added now). */
export const receiptFileField = receiptFileSchema.nullable().optional().transform((v) => v ?? null);

/** One line suggested from the receipt; ids are null when the catalog item was not recognized. */
export interface SuggestedLine {
  /** The text on the receipt (shown when the model or size could not be matched). */
  description: string;
  modelId: string | null;
  seatSizeId: string | null;
  quantity: number | null;
  /** Per chair, as on the receipt (null when not printed). */
  unitPrice: number | null;
}

export interface ReceiptSuggestion {
  /** A supplier of the list, when the name on the receipt matched one. */
  supplierId: string | null;
  /** The supplier's name as printed (shown when it is not in the list). */
  supplierName: string | null;
  /** "YYYY-MM-DD" or null. */
  documentDate: string | null;
  documentNumber: string | null;
  lines: SuggestedLine[];
}

/** A receipt file kept with an order / receiving (no data in lists – GET /purchase-documents/:id). */
export interface PurchaseDocumentSummary {
  id: string;
  mimeType: ReceiptFileType;
  createdAt: string;
  /** Kept with the order itself, or with one of its receivings ("קליטה 7"). */
  receiptNumber: number | null;
}

export interface PurchaseDocumentFile {
  id: string;
  mimeType: ReceiptFileType;
  /** data:… URL */
  dataUrl: string;
}

const isRealDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

/**
 * Cleans what the reader returned: unknown model / size ids → null (the screen asks to choose),
 * a quantity outside 1..999 → null, a negative or absurd price → null, an impossible date → null.
 * Lines without anything usable are dropped.
 */
export function cleanSuggestion(
  raw: ReceiptSuggestion,
  known: { modelIds: ReadonlySet<string>; seatSizeIds: ReadonlySet<string>; supplierIds: ReadonlySet<string> },
): ReceiptSuggestion {
  const text = (v: string | null | undefined, max: number) => {
    const t = (v ?? '').trim().slice(0, max);
    return t ? t : null;
  };
  const lines = raw.lines
    .map((l) => ({
      description: text(l.description, 120) ?? '',
      modelId: l.modelId && known.modelIds.has(l.modelId) ? l.modelId : null,
      seatSizeId: l.seatSizeId && known.seatSizeIds.has(l.seatSizeId) ? l.seatSizeId : null,
      quantity: Number.isInteger(l.quantity) && l.quantity! >= 1 && l.quantity! <= 999 ? l.quantity : null,
      unitPrice:
        typeof l.unitPrice === 'number' && Number.isFinite(l.unitPrice) && l.unitPrice >= 0 && l.unitPrice < 10_000_000
          ? Math.round(l.unitPrice * 100) / 100
          : null,
    }))
    .filter((l) => l.description || l.modelId || l.seatSizeId)
    .slice(0, 50);
  return {
    supplierId: raw.supplierId && known.supplierIds.has(raw.supplierId) ? raw.supplierId : null,
    supplierName: text(raw.supplierName, 80),
    documentDate: raw.documentDate && isRealDate(raw.documentDate) ? raw.documentDate : null,
    documentNumber: text(raw.documentNumber, 40),
    lines,
  };
}
