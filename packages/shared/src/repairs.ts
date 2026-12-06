import { z } from 'zod';
import { noteField } from './assignments.ts';

/**
 * Repairs (since 2026-12-02 – 4R-d – a simple state, no repair management): "שליחה לתיקון"
 * marks the chair "בתיקון" (optional short note) and opens the maintenance team's form;
 * "חזר מתיקון" marks it "תקין" again. A chair is "בתיקון" exactly while it has ONE open
 * repair row (who sent it, when, the note). Repair never ends an assignment. Photos and
 * fix notes of the earlier repair management stay in the database, unseen.
 */

export const REPAIR_MESSAGES = {
  alreadyInRepair: 'הכיסא כבר בתיקון.',
  notInRepair: 'הכיסא אינו בתיקון.',
  retired: 'הכיסא הוצא משימוש.',
  undoTooLate: 'כבר אי אפשר לבטל את השליחה לתיקון. אפשר ללחוץ "חזר מתיקון".',
} as const;

/** How long after "שליחה לתיקון" its "ביטול" is still accepted (the message shows it for 8 s). */
export const REPAIR_UNDO_SECONDS = 120;

/** POST /wheelchairs/:id/repairs – "שליחה לתיקון" (an optional short note). */
/**
 * The answer of "חזר מתיקון". A private chair whose owner has a temporary chair: that chair
 * (the screen offers to return it to storage at once; a bell reminder goes to the physio
 * managers until it is returned – after the 4R review).
 */
export interface CloseRepairResult {
  repairId: string;
  temporaryChair: { id: string; assetCode: string; patientDisplayName: string } | null;
}

export const openRepairSchema = z.object({ note: noteField });
/** POST /wheelchairs/:id/repairs/close – "חזר מתיקון" (nothing to fill in). */
export const closeRepairSchema = z.object({});
export type OpenRepairInput = z.input<typeof openRepairSchema>;

/** One send-to-repair in a chair's history (newest first). */
export interface RepairView {
  id: string;
  openedAt: string;
  openedBy: string;
  faultNote: string | null;
  closedAt: string | null;
  closedBy: string | null;
}

/** A row on the "תחזוקה" screen: a chair with an open repair. */
export interface OpenRepairItem {
  repairId: string;
  wheelchairId: string;
  assetCode: string;
  modelName: string;
  seatSizeLabel: string;
  /** Where the chair is: the patient's department (assigned) or its storage room. */
  locationName: string | null;
  /** "שם משפחה שם פרטי" when the chair is assigned (repair does not end it). */
  patientDisplayName: string | null;
  openedAt: string;
  openedBy: string;
  faultNote: string | null;
}

/** Whole days between the opening and `now` (for "פתוח X ימים"). */
export function daysOpen(openedAt: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(openedAt).getTime()) / 86_400_000));
}
