import { z } from 'zod';
import { ARMREST_TYPES, CONDITIONS, FOOTREST_TYPES } from './domain.ts';

/**
 * Validation for the create/edit wheelchair form.
 * Error messages are user-facing, so they are written in Hebrew.
 * The same schema will be reused by the API in Phase 2.
 */
export const SEAT_WIDTH_RANGE = { min: 30, max: 70 } as const;
export const SEAT_DEPTH_RANGE = { min: 30, max: 60 } as const;

const requiredId = (message: string) => z.string({ error: message }).min(1, { error: message });

const cmField = (label: string, range: { min: number; max: number }) =>
  z
    .number({ error: `יש להזין ${label} במספרים` })
    .int({ error: `${label} חייב/ת להיות מספר שלם בס"מ` })
    .min(range.min, { error: `${label} חייב/ת להיות לפחות ${range.min} ס"מ` })
    .max(range.max, { error: `${label} יכול/ה להיות לכל היותר ${range.max} ס"מ` });

export const wheelchairFormSchema = z.object({
  modelId: requiredId('יש לבחור דגם'),
  categoryId: requiredId('יש לבחור קטגוריה'),
  seatWidthCm: cmField('רוחב מושב', SEAT_WIDTH_RANGE),
  seatDepthCm: cmField('עומק מושב', SEAT_DEPTH_RANGE),
  footrestType: z.enum(FOOTREST_TYPES, { error: 'יש לבחור סוג משענת רגליים' }),
  armrestType: z.enum(ARMREST_TYPES, { error: 'יש לבחור סוג משענת ידיים' }),
  acquisitionDate: z
    .string({ error: 'יש להזין תאריך רכישה' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'יש להזין תאריך רכישה תקין' })
    .refine((value) => !Number.isNaN(Date.parse(value)), { error: 'יש להזין תאריך רכישה תקין' })
    .refine((value) => new Date(value) <= new Date(), {
      error: 'תאריך הרכישה לא יכול להיות בעתיד',
    }),
  serialNumber: z
    .string()
    .trim()
    .max(64, { error: 'מספר סידורי יכול להכיל עד 64 תווים' })
    .transform((v) => (v === '' ? null : v))
    .nullable(),
  accessoryIds: z.array(z.string()),
  notes: z
    .string()
    .trim()
    .max(1000, { error: 'ההערות יכולות להכיל עד 1000 תווים' })
    .transform((v) => (v === '' ? null : v))
    .nullable(),
  condition: z.enum(CONDITIONS, { error: 'יש לבחור מצב תקינות' }),
  lastReportedLocationId: z
    .string()
    .transform((v) => (v === '' ? null : v))
    .nullable(),
});

/** Values as the form holds them (before transforms). */
export type WheelchairFormInput = z.input<typeof wheelchairFormSchema>;
/** Clean values after validation (what gets sent to the API). */
export type WheelchairFormValues = z.output<typeof wheelchairFormSchema>;
