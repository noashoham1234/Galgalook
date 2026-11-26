import { z } from 'zod';
import type { Condition, WheelchairStatus } from './domain.ts';

/**
 * Patients: minimal records (no medical details). Identified by their UUID only –
 * the institution has no internal patient ID. The name is stored as two fields
 * in Hebrew and two in English; each part (first / last) is required in at
 * least ONE language (decided 2026-11-26). Always displayed as "שם משפחה שם
 * פרטי" (last name, then first name), in Hebrew when there is one.
 * `active` means "נמצא/ת במוסד" (still in the institution); a patient who left
 * is shown with the tag "עזב/ה את המוסד".
 */

export interface PatientName {
  firstName: string | null;
  lastName: string | null;
  /** Used when the Hebrew part is missing. */
  firstNameEn?: string | null;
  lastNameEn?: string | null;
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

/** "כהן דנה" – last name first, everywhere in the system (a missing Hebrew part falls back to English). */
export function formatPatientName(name: PatientName): string {
  return [name.lastName ?? name.lastNameEn, name.firstName ?? name.firstNameEn]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
    .join(' ');
}

/** Optional Hebrew name part. "" → null. */
const hebrewNameField = (label: string) =>
  z
    .string()
    .trim()
    .max(60, { error: `${label} יכול להכיל עד 60 תווים` })
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

export const NAME_PART_REQUIRED = {
  firstName: 'יש להזין שם פרטי, בעברית או באנגלית',
  lastName: 'יש להזין שם משפחה, בעברית או באנגלית',
} as const;

/** Optional English name part: Latin letters (first), digits, spaces, hyphen, apostrophe, dot. "" → null. */
const englishNameField = z
  .string()
  .trim()
  .max(60, { error: 'השם באנגלית יכול להכיל עד 60 תווים' })
  .regex(/^([A-Za-z][A-Za-z0-9 .'-]*)?$/, { error: 'אפשר להשתמש באותיות באנגלית, ספרות, רווח, מקף, נקודה וגרש' })
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null);

export const patientFormSchema = z
  .object({
  firstName: hebrewNameField('שם פרטי'),
  lastName: hebrewNameField('שם משפחה'),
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
  })
  .superRefine((v, ctx) => {
    if (!v.firstName && !v.firstNameEn) ctx.addIssue({ code: 'custom', path: ['firstName'], message: NAME_PART_REQUIRED.firstName });
    if (!v.lastName && !v.lastNameEn) ctx.addIssue({ code: 'custom', path: ['lastName'], message: NAME_PART_REQUIRED.lastName });
  });
/** PATCH /patients/:id/names – only the parts sent change ("" clears a part). */
export const patientNamesSchema = z.object({
  firstName: hebrewNameField('שם פרטי').optional(),
  lastName: hebrewNameField('שם משפחה').optional(),
  firstNameEn: englishNameField.optional(),
  lastNameEn: englishNameField.optional(),
});
export type PatientNamesInput = z.output<typeof patientNamesSchema>;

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
  firstName: string | null;
  lastName: string | null;
  /** "שם משפחה שם פרטי" */
  displayName: string;
  firstNameEn: string | null;
  lastNameEn: string | null;
  departmentId: string;
  departmentName: string;
  /** In the institution ("נמצא/ת במוסד"); false = "עזב/ה את המוסד". */
  active: boolean;
  /** The chair assigned to the patient now (also while in repair). */
  currentChair: { id: string; assetCode: string; modelName: string; seatSizeLabel: string; status: WheelchairStatus } | null;
}

/** One chair a patient had (or has), newest first. */
export interface PatientChairHistoryItem {
  id: string;
  wheelchairId: string;
  assetCode: string;
  modelName: string;
  seatSizeLabel: string;
  startedAt: string;
  endedAt: string | null;
  assignedBy: string;
  endedBy: string | null;
  startNote: string | null;
  endNote: string | null;
  endCondition: Condition | null;
}

/** A patient with their chair history (newest first). */
export interface PatientDetail extends PatientListItem {
  assignments: PatientChairHistoryItem[];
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
