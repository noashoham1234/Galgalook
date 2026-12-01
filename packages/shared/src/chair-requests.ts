import { z } from 'zod';
import { noteField } from './assignments.ts';

/**
 * Chair requests – the waiting list (Phase 4d, decided 2026-11-25):
 * a physiotherapist asks for a chair of a model + seat size for a patient,
 * "דחוף" or not. States: "פתוחה" → "הוזמן" → "התקבל", or "בוטלה" while not
 * received. A physiotherapist sees only their own requests; the physio manager
 * sees all (urgent first, then the oldest) and changes the status; management
 * sees all, view only. A patient has at most one active request.
 */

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
  urgent: z.boolean().default(false),
  note: noteField,
});
export type CreateChairRequestInput = z.input<typeof createChairRequestSchema>;

/** POST /chair-requests/:id/status – "הוזמן" / "התקבל" (physio manager) or "בוטלה" (requester or manager). */
export const changeRequestStatusSchema = z.object({
  status: z.enum(['ordered', 'received', 'cancelled'], { error: 'מצב לא מוכר' }),
});

export interface ChairRequestView {
  id: string;
  patient: { id: string; displayName: string; departmentName: string; active: boolean };
  modelId: string;
  modelName: string;
  seatSizeId: string;
  /** "45X40" */
  seatSizeLabel: string;
  urgent: boolean;
  note: string | null;
  status: ChairRequestStatus;
  requestedBy: { id: string; fullName: string };
  createdAt: string;
  statusChangedAt: string | null;
  statusChangedBy: string | null;
  /** Available chairs of exactly this model and size right now (for active requests; 0 otherwise). */
  matchingAvailable: number;
}

export interface ChairRequestQuery {
  /** Default 'active' (open + ordered). */
  status?: 'active' | 'all';
  patientId?: string;
}

/** The active request of a patient, for the chair picker (GET /patients/:id/active-request). */
export interface PatientActiveRequest {
  id: string;
  modelId: string;
  modelName: string;
  seatSizeId: string;
  seatSizeLabel: string;
  urgent: boolean;
}

/**
 * Groups requests by model + size, in the order of their first request – the
 * list comes from the server urgent first, then the oldest.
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
