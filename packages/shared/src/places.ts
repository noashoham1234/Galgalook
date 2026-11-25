import { z } from 'zod';

/**
 * Departments and storage rooms ("מחלקות ומיקומים"). Every department is also a
 * location (same name, kept in sync). Places are never deleted, only deactivated;
 * a deactivated place is hidden from pickers but stays in the history.
 */

export interface DepartmentOverview {
  id: string;
  name: string;
  active: boolean;
  /** The department's location (used by the chair-list location filter). */
  locationId: string;
  activePatients: number;
  /** Chairs assigned to the department's patients (also in repair). */
  chairs: number;
}

export interface StorageRoomOverview {
  /** Location id. */
  id: string;
  name: string;
  active: boolean;
  /** Unassigned, non-retired chairs kept there. */
  chairs: number;
}

export interface PlacesOverview {
  departments: DepartmentOverview[];
  storageRooms: StorageRoomOverview[];
}

export const placeNameSchema = z
  .string({ error: 'יש להזין שם' })
  .trim()
  .min(2, { error: 'יש להזין שם (לפחות 2 תווים)' })
  .max(40, { error: 'השם יכול להכיל עד 40 תווים' });

export const createPlaceSchema = z.object({ name: placeNameSchema });
export type CreatePlaceInput = z.input<typeof createPlaceSchema>;

export const updatePlaceSchema = z
  .object({ name: placeNameSchema.optional(), active: z.boolean().optional() })
  .refine((v) => v.name !== undefined || v.active !== undefined, { error: 'לא נשלח שינוי' });
export type UpdatePlaceInput = z.input<typeof updatePlaceSchema>;
