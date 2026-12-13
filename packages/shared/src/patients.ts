import { z } from 'zod';
import type { PatientActiveRequest } from './chair-requests.ts';
import type { ChairOwnership, Condition, WheelchairStatus } from './domain.ts';
import type { UserRole } from './auth.ts';

/**
 * Patients: minimal records (no medical details). Identified by their UUID only –
 * the institution has no internal patient ID. The name is stored as two fields
 * in Hebrew and two in English; each part (first / last) is required in at
 * least ONE language (decided 2026-11-26). Always displayed as "שם משפחה שם
 * פרטי" (last name, then first name), in Hebrew when there is one.
 * `presence` (2026-12-02): "במוסד", "עתיד/ה להיכנס" (expected – may already get a
 * chair and a request) or "עזב/ה את המוסד". `active` = not left (kept for every rule
 * that means "still with us"; the database keeps both in step).
 */

export const PATIENT_PRESENCES = ['present', 'expected', 'left'] as const;
export type PatientPresence = (typeof PATIENT_PRESENCES)[number];
export const PRESENCE_LABELS: Record<PatientPresence, string> = {
  present: 'במוסד',
  expected: 'עתיד/ה להיכנס',
  left: 'עזב/ה את המוסד',
};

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

/** The four name parts. */
export const NAME_PARTS = ['firstName', 'lastName', 'firstNameEn', 'lastNameEn'] as const;
export type NamePart = (typeof NAME_PARTS)[number];

/**
 * Per name part: true = suggested automatically (transliterated from the other language)
 * and not checked by a person yet. While a part is automatic, changing the other language
 * updates it; once typed in by hand it is never overwritten. Automatic English parts are
 * listed in "השלמות שם לבדיקה" before printing a name label (decided 2026-12-01).
 */
export type NameAuto = Record<NamePart, boolean>;
export const NO_AUTO_NAMES: NameAuto = { firstName: false, lastName: false, firstNameEn: false, lastNameEn: false };
const nameAutoSchema = z
  .object({ firstName: z.boolean(), lastName: z.boolean(), firstNameEn: z.boolean(), lastNameEn: z.boolean() })
  .optional()
  .transform((v) => v ?? NO_AUTO_NAMES);

/** An automatic mark only counts for a part that has a value. */
export function cleanNameAuto(names: Record<NamePart, string | null>, auto: NameAuto): NameAuto {
  return {
    firstName: auto.firstName && Boolean(names.firstName),
    lastName: auto.lastName && Boolean(names.lastName),
    firstNameEn: auto.firstNameEn && Boolean(names.firstNameEn),
    lastNameEn: auto.lastNameEn && Boolean(names.lastNameEn),
  };
}

/** An optional catalog id in a form: "" / null = none, missing = unchanged. */
const optionalId = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? undefined : v ? v : null));

export const patientFormSchema = z
  .object({
  firstName: hebrewNameField('שם פרטי'),
  lastName: hebrewNameField('שם משפחה'),
  /** "שם פרטי באנגלית" – optional, for the name label. */
  firstNameEn: englishNameField,
  /** "שם משפחה באנגלית" – optional, for the name label. */
  lastNameEn: englishNameField,
  departmentId: z.string({ error: 'יש לבחור מחלקה' }).min(1, { error: 'יש לבחור מחלקה' }),
  /** The three states (edit dialog). Without it, `active` decides: false → left. */
  presence: z.enum(PATIENT_PRESENCES).optional(),
  /** "נמצא/ת במוסד" (add dialog: unchecked = expected, sent as presence). Ignored when `presence` is sent. */
  active: z.boolean().optional(),
  /** Which parts were suggested automatically and not checked (see `NameAuto`). */
  nameAuto: nameAutoSchema,
  /** "ציוד נלווה" of the patient (4R-e). Missing = unchanged (a new patient: none). */
  accessoryIds: z.array(z.string().min(1)).max(50).optional(),
  /**
   * "מתאים ל…" ("one door", 2026-12-09): the model and the seat size that suit the patient – each
   * optional ("" = none), only for suggestions. Missing = unchanged.
   */
  fitModelId: optionalId,
  fitSeatSizeId: optionalId,
  /**
   * Same first and last name as a patient who is in the institution: the server
   * answers with a warning first; the user may continue by sending true.
   */
  allowDuplicateName: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.firstName && !v.firstNameEn) ctx.addIssue({ code: 'custom', path: ['firstName'], message: NAME_PART_REQUIRED.firstName });
    if (!v.lastName && !v.lastNameEn) ctx.addIssue({ code: 'custom', path: ['lastName'], message: NAME_PART_REQUIRED.lastName });
  })
  .transform((v) => {
    const presence: PatientPresence = v.presence ?? (v.active === false ? 'left' : 'present');
    return { ...v, presence, active: presence !== 'left' };
  });
/** PATCH /patients/:id/names – only the parts sent change ("" clears a part); a part sent counts as checked (not automatic). */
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
export interface PatientChairSummary {
  id: string;
  assetCode: string;
  modelName: string;
  seatSizeLabel: string;
  status: WheelchairStatus;
  ownership: ChairOwnership;
}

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
  /** Not left ("במוסד" or "עתיד/ה להיכנס"); false = "עזב/ה את המוסד". */
  active: boolean;
  presence: PatientPresence;
  /** The chair assigned to the patient now (also while in repair). */
  currentChair: PatientChairSummary | null;
  /**
   * A temporary institution chair while the patient's PRIVATE chair is in repair (after the 4R
   * review): tag "זמני – הכיסא הפרטי בתיקון". The private chair stays `currentChair`.
   */
  temporaryChair: PatientChairSummary | null;
  /** Which name parts are automatic suggestions not checked yet. */
  nameAuto: NameAuto;
  /** The patient's open / ordered chair request ("נשלחה בקשה לכיסא" tag while not answered). */
  activeRequest: PatientActiveRequest | null;
  /** "ממתין/ה לכיסא": since when a transfer chain left the patient without a chair (null = not waiting). */
  waitingSince: string | null;
  /** "ציוד נלווה" of the patient (4R-e), sorted by name; deactivated ones are marked. */
  accessories: Array<{ id: string; name: string; active: boolean }>;
  /** When the patient was added ("נוסף/ה ב-…" tells two patients with the same name apart; "האחרון שנוסף קודם"). */
  createdAt: string;
  /** "מתאים ל…" – the model and seat size that suit the patient (either may be missing); null = nothing set. */
  fit: PatientFit | null;
}

/** "מתאים ל…" (2026-12-09): suggestions only, never a rule. */
export interface PatientFit {
  modelId: string | null;
  modelName: string | null;
  seatSizeId: string | null;
  seatSizeLabel: string | null;
}

/** "ריקליינר 45X40", "ריקליינר", "45X40" – or null when nothing is set. */
export function fitLabel(fit: PatientFit | null): string | null {
  if (!fit) return null;
  const text = [fit.modelName, fit.seatSizeLabel].filter(Boolean).join(' ');
  return text || null;
}

/** Patient lists (2026-12-07): by name (last name, then first name) – the default – or the newest first. */
export const PATIENT_SORTS = ['name', 'newest'] as const;
export type PatientSort = (typeof PATIENT_SORTS)[number];
export const PATIENT_SORT_LABELS: Record<PatientSort, string> = { name: 'לפי א"ב', newest: 'האחרון שנוסף קודם' };

type Sortable = { lastName: string | null; firstName: string | null; lastNameEn: string | null; firstNameEn: string | null; createdAt: string };
const byText = (a: string | null, b: string | null) => (a ?? '').localeCompare(b ?? '', 'he');

/** A sorted copy. Names fall back to English (a patient may have only English names); same names: the older first. */
export function sortPatients<T extends Sortable>(list: readonly T[], sort: PatientSort = 'name'): T[] {
  const copy = [...list];
  if (sort === 'newest') return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return copy.sort(
    (a, b) =>
      byText(a.lastName ?? a.lastNameEn, b.lastName ?? b.lastNameEn) ||
      byText(a.firstName ?? a.firstNameEn, b.firstName ?? b.firstNameEn) ||
      a.createdAt.localeCompare(b.createdAt),
  );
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

/** Phase 6d: one opening of a patient's page (several openings within this many minutes count once). */
export const PATIENT_VIEW_MERGE_MINUTES = 5;

export interface PatientViewEntry {
  userName: string;
  role: UserRole;
  viewedAt: string;
}

/** "מי צפה בדף": the newest openings (up to `PATIENT_VIEWS_SHOWN`) and how many there are in all. */
export interface PatientViews {
  total: number;
  items: PatientViewEntry[];
}

export const PATIENT_VIEWS_SHOWN = 100;

export interface PatientQuery {
  /** First or last name (each word matches either). */
  q?: string;
  departmentId?: string;
  /** "המחלקות שלי": only patients of these departments. */
  departmentIds?: string[];
  /** Default: only patients in the institution. 'all' adds those who left. */
  status?: 'active' | 'inactive' | 'all';
}

/** Moving a patient to another department: the assigned chair moves with them. */
export const PATIENT_MOVE_REASON = 'העברת מטופל/ת בין מחלקות';
