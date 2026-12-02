import { z } from 'zod';
import { ARMREST_TYPES, CHAIR_OWNERSHIPS, CONDITIONS, FOOTREST_TYPES } from './domain.ts';

/** Private chairs (4R-e). */
export const PRIVATE_CHAIR_MESSAGES = {
  ownerMissing: 'יש לבחור את המטופל/ת שהכיסא שלו/ה',
  ownerCannot: 'אפשר לבחור רק מטופל/ת שבמוסד (או עתיד/ה להיכנס) ואין לו/ה כיסא.',
  notWithOwner: 'כיסא פרטי נשאר תמיד אצל הבעלים: אי אפשר לשייך, להעביר או להחזיר אותו למחסן.',
  unassignedToPrivate: 'כדי לסמן כיסא כ"פרטי" הוא צריך להיות משויך לבעלים שלו. מוסיפים כיסא פרטי ישירות לבעלים.',
  ownerHasPrivate: 'למטופל/ת יש כיסא פרטי. כדי לתת לו/ה כיסא של המוסד, קודם מסמנים את הכיסא הפרטי "של המוסד" ומחזירים אותו.',
  leftWithOwner: 'כיסא פרטי – יצא עם המטופל/ת',
} as const;

/**
 * Validation for the create/edit wheelchair form.
 * Error messages are user-facing, so they are written in Hebrew.
 * The same schemas are reused by the API (Phase 2).
 *
 * Required: model, seat size, condition, and – for a chair that is not
 * assigned to a patient – the storage room. Everything else is optional.
 */

const requiredId = (message: string) => z.string({ error: message }).min(1, { error: message });

/** Optional free text: trimmed, '' becomes null. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, { error: message })
    .transform((v) => (v === '' ? null : v))
    .nullable();

/** Optional select: '' (the "not entered" option) becomes null. */
const optionalEnum = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z.union([z.literal('').transform(() => null), z.enum(values, { error: message })]).nullable();

const baseSchema = z.object({
  modelId: requiredId('יש לבחור דגם'),
  seatSizeId: requiredId('יש לבחור מידה'),
  condition: z.enum(CONDITIONS, { error: 'יש לבחור מצב תקינות' }),
  storageLocationId: z
    .string()
    .transform((v) => (v === '' ? null : v))
    .nullable(),
  manufacturer: optionalText(100, 'שם היצרן יכול להכיל עד 100 תווים'),
  serialNumber: optionalText(64, 'מספר סידורי יכול להכיל עד 64 תווים'),
  acquisitionDate: z
    .union([
      z.literal('').transform(() => null),
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'יש להזין תאריך רכישה תקין' })
        .refine((value) => !Number.isNaN(Date.parse(value)), { error: 'יש להזין תאריך רכישה תקין' })
        .refine((value) => new Date(value) <= new Date(), { error: 'תאריך הרכישה לא יכול להיות בעתיד' }),
    ])
    .nullable(),
  footrestType: optionalEnum(FOOTREST_TYPES, 'יש לבחור סוג משענת רגליים מהרשימה'),
  armrestType: optionalEnum(ARMREST_TYPES, 'יש לבחור סוג משענת ידיים מהרשימה'),
  /** No longer in the chair form (4R-e: accessories belong to the patient); kept optional for old clients. */
  accessoryIds: z.array(z.string()).optional(),
  notes: optionalText(1000, 'ההערות יכולות להכיל עד 1000 תווים'),
  /** "של המוסד" (default) or "פרטי" (4R-e). */
  ownership: z.enum(CHAIR_OWNERSHIPS, { error: 'יש לבחור של מי הכיסא' }).default('institution'),
  /** The owner of a private chair (a new chair is assigned to them at once). */
  ownerPatientId: z
    .string()
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});

/**
 * Form for a chair that is NOT assigned to a patient (including every new chair):
 * the storage room is required, because that is where the chair is.
 */
export const wheelchairFormSchema = baseSchema
  // A private chair is with its owner from the start: an owner instead of a storage room.
  .refine((v) => v.ownership === 'private' || v.storageLocationId !== null, {
    path: ['storageLocationId'],
    error: 'יש לבחור מחסן',
  })
  .refine((v) => v.ownership !== 'private' || v.ownerPatientId !== null, {
    path: ['ownerPatientId'],
    error: PRIVATE_CHAIR_MESSAGES.ownerMissing,
  })
  .transform((v) => (v.ownership === 'private' ? { ...v, storageLocationId: null } : { ...v, ownerPatientId: null }));

/**
 * Form for a chair that IS assigned: its location is the patient's department,
 * so any storage value is ignored (stored as null).
 */
export const assignedWheelchairFormSchema = baseSchema.transform((v) => ({ ...v, storageLocationId: null }));

/** Values as the form holds them (before transforms). */
export type WheelchairFormInput = z.input<typeof baseSchema>;
/** Clean values after validation (what gets sent to the API). */
export type WheelchairFormValues = z.output<typeof baseSchema>;

/** Retiring a chair ("הוצאה משימוש") requires a reason. */
export const retireWheelchairSchema = z.object({
  reason: z
    .string({ error: 'יש לכתוב את סיבת ההוצאה משימוש' })
    .trim()
    .min(2, { error: 'יש לכתוב את סיבת ההוצאה משימוש' })
    .max(500, { error: 'הסיבה יכולה להכיל עד 500 תווים' }),
});
export type RetireWheelchairInput = z.input<typeof retireWheelchairSchema>;

/** A chair still assigned to a patient must be returned (Phase 4) before it can be retired. */
export const RETIRE_ASSIGNED_MESSAGE = 'אי אפשר להוציא משימוש כיסא שמשויך למטופל/ת. יש להחזיר אותו קודם למחסן.';

/**
 * Form schema without the storage-room rule; the API picks
 * wheelchairFormSchema / assignedWheelchairFormSchema by the chair's state.
 */
export const wheelchairFormBaseSchema = baseSchema;
