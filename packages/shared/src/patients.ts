import { z } from 'zod';

/**
 * Patients: minimal records (no medical details). Identified by their UUID only –
 * the institution has no internal patient ID. The name is stored as two fields
 * and always displayed as "שם משפחה שם פרטי" (last name, then first name).
 * `active` means "נמצא/ת במוסד" (still in the institution); a patient who left
 * is shown with the tag "עזב/ה את המוסד".
 */

export interface PatientName {
  firstName: string;
  lastName: string;
}

/**
 * The English name on the name label: "LASTNAME FIRSTNAME" in capitals (same
 * order as the Hebrew). null when neither English field was entered.
 */
export function formatEnglishName(name: { firstNameEn: string | null; lastNameEn: string | null }): string | null {
  const text = [name.lastNameEn, name.firstNameEn]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
    .join(' ')
    .toUpperCase();
  return text || null;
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

/** Optional English name part: Latin letters, spaces, hyphen, apostrophe, dot. "" → null. */
const englishNameField = z
  .string()
  .trim()
  .max(60, { error: 'השם באנגלית יכול להכיל עד 60 תווים' })
  .regex(/^([A-Za-z][A-Za-z .'-]*)?$/, { error: 'אפשר להשתמש רק באותיות באנגלית, רווח, מקף, נקודה וגרש' })
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null);

export const patientFormSchema = z.object({
  firstName: nameField('שם פרטי'),
  lastName: nameField('שם משפחה'),
  /** "שם פרטי באנגלית" – optional, for the name label. */
  firstNameEn: englishNameField,
  /** "שם משפחה באנגלית" – optional, for the name label. */
  lastNameEn: englishNameField,
  departmentId: z.string({ error: 'יש לבחור מחלקה' }).min(1, { error: 'יש לבחור מחלקה' }),
  /** "נמצא/ת במוסד" (checked by default). */
  active: z.boolean(),
  /**
   * Same first and last name as a patient who is in the institution: the server
   * answers with a warning first; the user may continue by sending true.
   */
  allowDuplicateName: z.boolean().optional(),
});
export type PatientFormInput = z.input<typeof patientFormSchema>;
export type PatientFormValues = z.output<typeof patientFormSchema>;

/** Error code (409) of the "same name" warning; `message` names the department(s). */
export const DUPLICATE_PATIENT_NAME = 'duplicate_patient_name';

export function duplicatePatientNameMessage(departmentNames: string[]): string {
  return `קיים/ת כבר מטופל/ת בשם הזה במחלקה ${departmentNames.join(', ')}.`;
}

/** One row in the patients list. */
export interface PatientListItem {
  id: string;
  firstName: string;
  lastName: string;
  /** "שם משפחה שם פרטי" */
  displayName: string;
  firstNameEn: string | null;
  lastNameEn: string | null;
  departmentId: string;
  departmentName: string;
  /** In the institution ("נמצא/ת במוסד"); false = "עזב/ה את המוסד". */
  active: boolean;
  /** The chair assigned to the patient now (also while in repair). */
  currentChair: { id: string; assetCode: string; modelName: string; seatSizeLabel: string } | null;
}

/** A patient with their chair history (newest first). */
export interface PatientDetail extends PatientListItem {
  assignments: Array<{ id: string; wheelchairId: string; assetCode: string; startedAt: string; endedAt: string | null }>;
}

export interface PatientQuery {
  /** First or last name (each word matches either). */
  q?: string;
  departmentId?: string;
  /** Default: only patients in the institution. 'all' adds those who left. */
  status?: 'active' | 'inactive' | 'all';
}

/** Moving a patient to another department: the assigned chair moves with them. */
export const PATIENT_MOVE_REASON = 'העברת מטופל/ת בין מחלקות';
