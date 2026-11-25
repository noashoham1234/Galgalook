import { z } from 'zod';

/**
 * Patients: minimal records (no medical details). The name is stored as two
 * fields and always displayed as "שם משפחה שם פרטי" (last name, then first name).
 */

export interface PatientName {
  firstName: string;
  lastName: string;
}

/** "כהן דנה" – last name first, everywhere in the system. */
export function formatPatientName(name: PatientName): string {
  return [name.lastName, name.firstName].map((s) => s.trim()).filter(Boolean).join(' ');
}

const nameField = (label: string) =>
  z
    .string({ error: `יש להזין ${label}` })
    .trim()
    .min(1, { error: `יש להזין ${label}` })
    .max(60, { error: `${label} יכול להכיל עד 60 תווים` });

export const patientFormSchema = z.object({
  internalId: z
    .string({ error: 'יש להזין מזהה פנימי' })
    .trim()
    .min(1, { error: 'יש להזין מזהה פנימי' })
    .max(40, { error: 'המזהה הפנימי יכול להכיל עד 40 תווים' }),
  firstName: nameField('שם פרטי'),
  lastName: nameField('שם משפחה'),
  departmentId: z.string({ error: 'יש לבחור מחלקה' }).min(1, { error: 'יש לבחור מחלקה' }),
  active: z.boolean(),
});
export type PatientFormInput = z.input<typeof patientFormSchema>;
export type PatientFormValues = z.output<typeof patientFormSchema>;

/** One row in the patients list. */
export interface PatientListItem {
  id: string;
  internalId: string;
  firstName: string;
  lastName: string;
  /** "שם משפחה שם פרטי" */
  displayName: string;
  departmentId: string;
  departmentName: string;
  active: boolean;
  /** The chair assigned to the patient now (also while in repair). */
  currentChair: { id: string; assetCode: string } | null;
}

/** A patient with their chair history (newest first). */
export interface PatientDetail extends PatientListItem {
  assignments: Array<{ id: string; wheelchairId: string; assetCode: string; startedAt: string; endedAt: string | null }>;
}

export interface PatientQuery {
  /** Name (first or last) or internal ID. */
  q?: string;
  departmentId?: string;
  status?: 'active' | 'inactive' | 'all';
}

/** Moving a patient to another department: the assigned chair moves with them. */
export const PATIENT_MOVE_REASON = 'העברת מטופל/ת בין מחלקות';
