import { z } from 'zod';
import { noteField } from './assignments.ts';
import { dataUrlBytes, parseImageDataUrl } from './institution.ts';

/**
 * Repairs (Phase 4b). A chair is "בתיקון" exactly while it has an open repair:
 * "העברה לתיקון" (or a return / replacement with "צריך תיקון") opens one,
 * "סיום תיקון – הכיסא תקין" closes it. Repair never ends an assignment.
 * Photos of the CHAIR (never of patients) may be added when opening and closing.
 */

export const REPAIR_PHOTO_LIMITS = {
  /** Per step (opening / closing). */
  maxPhotos: 4,
  /** Bytes of one photo after it was shrunk on the device. */
  maxBytes: 1_000_000,
  /** The device shrinks a photo to at most this many pixels on its long side. */
  maxLongSide: 1600,
} as const;

/** Shown next to the photo button. */
export const PHOTO_PRIVACY_NOTE = 'לצלם את הכיסא בלבד, בלי מטופלים';

export const REPAIR_MESSAGES = {
  alreadyInRepair: 'הכיסא כבר בתיקון.',
  notInRepair: 'הכיסא אינו בתיקון.',
  retired: 'הכיסא הוצא משימוש.',
  badPhoto: 'אחת התמונות אינה קובץ JPG או PNG תקין.',
  tooManyPhotos: `אפשר לצרף עד ${REPAIR_PHOTO_LIMITS.maxPhotos} תמונות.`,
  photoTooBig: 'התמונה גדולה מדי גם אחרי הקטנה. נסו תמונה אחרת.',
  photoNotFound: 'התמונה לא נמצאה.',
} as const;

const photoSchema = z
  .string()
  .refine((v) => parseImageDataUrl(v) !== null, { error: REPAIR_MESSAGES.badPhoto })
  .refine((v) => dataUrlBytes(v) <= REPAIR_PHOTO_LIMITS.maxBytes, { error: REPAIR_MESSAGES.photoTooBig });

const repairStepSchema = z.object({
  note: noteField,
  /** JPEG / PNG data URLs, already shrunk on the device. */
  photos: z.array(photoSchema).max(REPAIR_PHOTO_LIMITS.maxPhotos, { error: REPAIR_MESSAGES.tooManyPhotos }).default([]),
});

/** POST /wheelchairs/:id/repairs – "העברה לתיקון" (note = "מה התקלה?"). */
export const openRepairSchema = repairStepSchema;
/** POST /wheelchairs/:id/repairs/close – "סיום תיקון – הכיסא תקין" (note = "מה תוקן?"). */
export const closeRepairSchema = repairStepSchema;
export type RepairStepInput = z.input<typeof repairStepSchema>;

export type RepairPhotoStage = 'opened' | 'closed';

/** One repair in a chair's history (newest first). */
export interface RepairView {
  id: string;
  openedAt: string;
  openedBy: string;
  faultNote: string | null;
  closedAt: string | null;
  closedBy: string | null;
  fixNote: string | null;
  photos: Array<{ id: string; stage: RepairPhotoStage }>;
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
  photoCount: number;
}

/** GET /repair-photos/:id */
export interface RepairPhotoData {
  id: string;
  /** "data:image/jpeg;base64,…" */
  dataUrl: string;
}

/** Whole days between the opening and `now` (for "פתוח X ימים"). */
export function daysOpen(openedAt: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(openedAt).getTime()) / 86_400_000));
}
