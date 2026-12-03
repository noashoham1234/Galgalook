import { z } from 'zod';
import { noteField } from './assignments.ts';

/**
 * Chair requests – the waiting list (Phase 4d, decided 2026-11-25):
 * a physiotherapist asks for a chair of a model + seat size for a patient,
 * with an urgency from 1 (not urgent) to 10 (very urgent; since 2026-12-01 –
 * before it was "דחוף" yes / no). States: "פתוחה" → "הוזמן" → "התקבל", or
 * "בוטלה" while not received. A physiotherapist sees only their own requests;
 * the physio manager sees all (most urgent first, then the oldest) and changes
 * the status; management sees all, view only. A patient has at most one active request.
 */

export const URGENCY_MIN = 1;
export const URGENCY_MAX = 10;
export const URGENCY_DEFAULT = 5;
/** A request is counted as "דחופה" (dashboard, group counts) from this urgency up. */
export const URGENT_FROM = 8;
export const isUrgent = (urgency: number): boolean => urgency >= URGENT_FROM;

/** "דחיפות 8" */
export const urgencyLabel = (urgency: number): string => `דחיפות ${urgency}`;

export const urgencyField = z
  .number({ error: 'יש לבחור דחיפות מ-1 עד 10' })
  .int({ error: 'יש לבחור דחיפות מ-1 עד 10' })
  .min(URGENCY_MIN, { error: 'יש לבחור דחיפות מ-1 עד 10' })
  .max(URGENCY_MAX, { error: 'יש לבחור דחיפות מ-1 עד 10' })
  .default(URGENCY_DEFAULT);

export const CHAIR_REQUEST_STATUSES = ['open', 'ordered', 'received', 'cancelled'] as const;
export type ChairRequestStatus = (typeof CHAIR_REQUEST_STATUSES)[number];
/** "Active" = still waiting for a chair. */
export const ACTIVE_REQUEST_STATUSES = ['open', 'ordered'] as const satisfies readonly ChairRequestStatus[];

export const REQUEST_STATUS_LABELS: Record<ChairRequestStatus, string> = {
  open: 'פתוחה',
  ordered: 'הוזמן',
  received: 'התקבל',
  cancelled: 'בוטלה',
};

/** Which status may follow which. */
export const REQUEST_TRANSITIONS: Record<ChairRequestStatus, readonly ChairRequestStatus[]> = {
  open: ['ordered', 'received', 'cancelled'],
  ordered: ['received', 'cancelled'],
  received: [],
  cancelled: [],
};

export function canChangeRequestStatus(from: ChairRequestStatus, to: ChairRequestStatus): boolean {
  return REQUEST_TRANSITIONS[from].includes(to);
}

export const REQUEST_MESSAGES = {
  notFound: 'הבקשה לא נמצאה.',
  patientLeft: 'אי אפשר לבקש כיסא למטופל/ת שעזב/ה את המוסד.',
  alreadyActive: 'למטופל/ת כבר יש בקשה פתוחה לכיסא. אפשר לבטל אותה וליצור חדשה.',
  badTransition: 'אי אפשר לשנות כך את מצב הבקשה (בקשה שהתקבלה או בוטלה נשארת כך).',
  modelMissing: 'יש לבחור דגם מהרשימה.',
  sizeMissing: 'יש לבחור מידה מהרשימה.',
} as const;

/** POST /chair-requests – "בקשה לכיסא". */
export const createChairRequestSchema = z.object({
  patientId: z.string().min(1, { error: 'יש לבחור מטופל/ת' }),
  modelId: z.string({ error: REQUEST_MESSAGES.modelMissing }).min(1, { error: REQUEST_MESSAGES.modelMissing }),
  seatSizeId: z.string({ error: REQUEST_MESSAGES.sizeMissing }).min(1, { error: REQUEST_MESSAGES.sizeMissing }),
  urgency: urgencyField,
  note: noteField,
});
export type CreateChairRequestInput = z.input<typeof createChairRequestSchema>;

/** POST /chair-requests/:id/status – "הוזמן" / "התקבל" (physio manager) or "בוטלה" (requester or manager). */
export const changeRequestStatusSchema = z.object({
  status: z.enum(['ordered', 'received', 'cancelled'], { error: 'מצב לא מוכר' }),
  /** With "הוזמן" only (Phase 5a): the order the chair was ordered in; missing / null = "ללא הזמנה במערכת". */
  orderId: z.string().nullable().optional().transform((v) => v || null),
});
export type ChangeRequestStatusInput = z.input<typeof changeRequestStatusSchema>;

export interface ChairRequestView {
  id: string;
  patient: { id: string; displayName: string; departmentName: string; active: boolean };
  modelId: string;
  modelName: string;
  seatSizeId: string;
  /** "45X40" */
  seatSizeLabel: string;
  urgency: number;
  note: string | null;
  status: ChairRequestStatus;
  /**
   * Someone answered it: the physio manager marked it "הוזמן" / "התקבל" / "בוטלה", or a
   * "כיסא מתאים התפנה" notification was sent for it. Until then the patient shows the
   * "נשלחה בקשה לכיסא" tag instead of "שיוך כיסא".
   */
  answered: boolean;
  requestedBy: { id: string; fullName: string };
  createdAt: string;
  statusChangedAt: string | null;
  statusChangedBy: string | null;
  /** When it was marked "הוזמן" (kept after "התקבל"). */
  orderedAt: string | null;
  /** The order it was marked "הוזמן" with (Phase 5a), or null. Never with a price. */
  order: { id: string; orderNumber: number; supplierName: string } | null;
  /** Available chairs of exactly this model and size right now (for active requests; 0 otherwise). */
  matchingAvailable: number;
}

export interface ChairRequestQuery {
  /** Default 'active' (open + ordered). */
  status?: 'active' | 'all';
  patientId?: string;
  /** "המחלקות שלי": only requests for patients of these departments. */
  departmentIds?: string[];
}

/**
 * The active request of a patient: for the chair picker (GET /patients/:id/active-request)
 * and in the patients list / patient page ("נשלחה בקשה לכיסא" tag, `PatientListItem.activeRequest`).
 */
export interface PatientActiveRequest {
  id: string;
  modelId: string;
  modelName: string;
  seatSizeId: string;
  seatSizeLabel: string;
  urgency: number;
  status: 'open' | 'ordered';
  /** See `ChairRequestView.answered`. */
  answered: boolean;
  note: string | null;
  requestedBy: { id: string; fullName: string };
  createdAt: string;
}

/**
 * Groups requests by model + size, in the order of their first request – the
 * list comes from the server most urgent first, then the oldest.
 */
export function groupRequestsByModelAndSize<T extends { modelId: string; seatSizeId: string }>(items: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = `${item.modelId}|${item.seatSizeId}`;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}

/**
 * One row of the "היסטוריה" summary, per model + size: every request ever marked "הוזמן"
 * (also when it was received later), how many of THOSE were received, and how many were cancelled.
 */
export interface RequestHistorySummaryRow {
  modelId: string;
  modelName: string;
  seatSizeId: string;
  seatSizeLabel: string;
  ordered: number;
  received: number;
  cancelled: number;
}

/**
 * "בקשות לכיסאות" → "היסטוריה" (after the 4R review, 2026-12-03): the requests that were handled
 * ("הוזמן", "התקבל", "בוטלה"), newest change first, and a summary per model + size. "הוזמנו" counts
 * every request that was ever ordered (`orderedAt`), also when it was received later; "התקבלו" =
 * how many of those already arrived (user decision 2026-12-03).
 */
export function requestHistory<
  T extends Pick<ChairRequestView, 'modelId' | 'modelName' | 'seatSizeId' | 'seatSizeLabel' | 'status' | 'statusChangedAt' | 'createdAt' | 'orderedAt'>,
>(
  items: T[],
): { rows: T[]; summary: RequestHistorySummaryRow[] } {
  const rows = items
    .filter((r) => r.status !== 'open')
    .sort((a, b) => (b.statusChangedAt ?? b.createdAt).localeCompare(a.statusChangedAt ?? a.createdAt));
  const summary = groupRequestsByModelAndSize(rows).map((group) => {
    const first = group[0]!;
    const ordered = group.filter((r) => r.orderedAt !== null);
    return {
      modelId: first.modelId,
      modelName: first.modelName,
      seatSizeId: first.seatSizeId,
      seatSizeLabel: first.seatSizeLabel,
      ordered: ordered.length,
      received: ordered.filter((r) => r.status === 'received').length,
      cancelled: group.filter((r) => r.status === 'cancelled').length,
    };
  });
  summary.sort((a, b) => a.modelName.localeCompare(b.modelName, 'he') || a.seatSizeLabel.localeCompare(b.seatSizeLabel));
  return { rows, summary };
}
