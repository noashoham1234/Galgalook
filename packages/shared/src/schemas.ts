import { z } from 'zod';
import { ARMREST_TYPES, CONDITIONS, FOOTREST_TYPES } from './domain.ts';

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
  accessoryIds: z.array(z.string()),
  notes: optionalText(1000, 'ההערות יכולות להכיל עד 1000 תווים'),
});

/**
 * Form for a chair that is NOT assigned to a patient (including every new chair):
 * the storage room is required, because that is where the chair is.
 */
export const wheelchairFormSchema = baseSchema.refine((v) => v.storageLocationId !== null, {
  path: ['storageLocationId'],
  error: 'יש לבחור מחסן',
});

/**
 * Form for a chair that IS assigned: its location is the patient's department,
 * so any storage value is ignored (stored as null).
 */
export const assignedWheelchairFormSchema = baseSchema.transform((v) => ({ ...v, storageLocationId: null }));

/** Values as the form holds them (before transforms). */
export type WheelchairFormInput = z.input<typeof baseSchema>;
/** Clean values after validation (what gets sent to the API). */
export type WheelchairFormValues = z.output<typeof baseSchema>;
