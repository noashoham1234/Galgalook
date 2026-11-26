import { z } from 'zod';
import type { Condition, LifecycleState } from './domain.ts';

/**
 * Assignments (Phase 4): assign a chair to a patient, return it to storage,
 * replace a patient's chair. A patient has at most ONE chair at a time (a new
 * chair = a replacement); a chair has at most one patient. Repair never ends
 * an assignment. The server checks every rule inside one transaction.
 */

/** Optional free-text note kept in the chair's and the patient's history. "" → null. */
const noteField = z
  .string()
  .trim()
  .max(500, { error: 'ההערה יכולה להכיל עד 500 תווים' })
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null);

/** The answer when a chair comes back: fine → available; needs repair → in repair (in that storage room). */
export const RETURN_CONDITIONS = ['ready', 'in_repair'] as const satisfies readonly Condition[];

const storageField = z.string({ error: 'יש לבחור מחסן' }).min(1, { error: 'יש לבחור מחסן' });
const conditionField = z.enum(RETURN_CONDITIONS, { error: 'יש לבחור אם הכיסא תקין או צריך תיקון' });

/** POST /assignments */
export const assignChairSchema = z.object({
  wheelchairId: z.string().min(1, { error: 'יש לבחור כיסא' }),
  patientId: z.string().min(1, { error: 'יש לבחור מטופל/ת' }),
  note: noteField,
});
export type AssignChairInput = z.input<typeof assignChairSchema>;

/** POST /wheelchairs/:id/return */
export const returnChairSchema = z.object({
  storageLocationId: storageField,
  condition: conditionField,
  note: noteField,
});
export type ReturnChairInput = z.input<typeof returnChairSchema>;

/** POST /patients/:id/replace-chair – the old chair goes back to storage like a return. */
export const replaceChairSchema = z.object({
  wheelchairId: z.string().min(1, { error: 'יש לבחור את הכיסא החדש' }),
  storageLocationId: storageField,
  condition: conditionField,
  note: noteField,
});
export type ReplaceChairInput = z.input<typeof replaceChairSchema>;

export const ASSIGNMENT_MESSAGES = {
  chairRetired: 'הכיסא הוצא משימוש ואי אפשר לשייך אותו.',
  chairInRepair: 'הכיסא בתיקון ואי אפשר לשייך אותו עד שיחזור לתקין.',
  chairTaken: 'הכיסא כבר משויך למטופל/ת אחר/ת. רעננו את המסך ובחרו כיסא אחר.',
  chairNotAssigned: 'הכיסא אינו משויך כרגע למטופל/ת.',
  sameChair: 'זה הכיסא שכבר משויך למטופל/ת. בחרו כיסא אחר.',
  patientLeft: 'המטופל/ת עזב/ה את המוסד, ולכן אי אפשר לשייך לו/ה כיסא חדש. אפשר רק להחזיר את הכיסא שלו/ה.',
  patientHasChair: 'למטופל/ת כבר יש כיסא. כדי לתת כיסא אחר, משתמשים ב"החלפת כיסא".',
  patientNoChair: 'למטופל/ת אין כרגע כיסא.',
  storageMissing: 'יש לבחור אחד מהמחסנים',
} as const;

/** Movement history reasons (the demo data uses the same words). */
export const ASSIGNMENT_MOVE_REASONS = {
  assigned: 'שיוך למטופל/ת',
  returned: 'החזרה למחסן',
  replacedIn: 'החלפת כיסא – שיוך למטופל/ת',
  replacedOut: 'החלפת כיסא – החזרה למחסן',
} as const;

/** Why a chair cannot be given to a patient now (null = it can). Same rule as `isAssignable`. */
export function chairAssignProblem(chair: { lifecycle: LifecycleState; condition: Condition; hasActiveAssignment: boolean }): string | null {
  if (chair.lifecycle === 'retired') return ASSIGNMENT_MESSAGES.chairRetired;
  if (chair.hasActiveAssignment) return ASSIGNMENT_MESSAGES.chairTaken;
  if (chair.condition === 'in_repair') return ASSIGNMENT_MESSAGES.chairInRepair;
  return null;
}

/** After a return / replacement: the name label on the chair is now wrong. */
export function removeNameLabelReminder(patientDisplayName: string, assetCode: string): string {
  return `יש להסיר את מדבקת השם של ${patientDisplayName} מהכיסא ${assetCode}.`;
}

/** What the API answers after assign / return / replace (the web shows the next step). */
export interface AssignmentResult {
  patientId: string;
  /** "שם משפחה שם פרטי" */
  patientDisplayName: string;
  departmentName: string;
  /** The chair the patient has now (null after a return). */
  wheelchairId: string | null;
  assetCode: string | null;
  /** The chair that went back to storage (return / replacement). */
  returned: { wheelchairId: string; assetCode: string; storageName: string; condition: Condition } | null;
}
