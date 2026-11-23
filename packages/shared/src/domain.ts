/**
 * Core domain types for GalgaLook.
 *
 * These types describe the data the UI works with. In Phase 2 the NestJS API
 * and Prisma schema will be designed to match them (or they will be updated
 * together), so the web app and the API share one vocabulary.
 */

/** Long-term state of a physical asset. A retired chair is never deleted. */
export const LIFECYCLE_STATES = ['active', 'retired'] as const;
export type LifecycleState = (typeof LIFECYCLE_STATES)[number];

/** Technical condition of a chair: usable ("ready") or waiting for / under repair ("in_repair"). */
export const CONDITIONS = ['ready', 'in_repair'] as const;
export type Condition = (typeof CONDITIONS)[number];

/**
 * Derived, display-only status. Never stored: always computed from
 * lifecycle + condition + active assignment (see `deriveWheelchairStatus`).
 */
export const WHEELCHAIR_STATUSES = [
  'available',
  'assigned',
  'in_repair',
  'retired',
] as const;
export type WheelchairStatus = (typeof WHEELCHAIR_STATUSES)[number];

export const LOCATION_TYPES = ['department', 'storage', 'maintenance', 'other'] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const FOOTREST_TYPES = ['swing_away', 'elevating', 'fixed', 'none'] as const;
export type FootrestType = (typeof FOOTREST_TYPES)[number];

export const ARMREST_TYPES = ['fixed', 'removable', 'flip_up', 'height_adjustable'] as const;
export type ArmrestType = (typeof ARMREST_TYPES)[number];

/** ISO-8601 date string, e.g. "2021-04-30". */
export type IsoDate = string;
/** ISO-8601 date-time string, e.g. "2026-11-20T09:15:00.000Z". */
export type IsoDateTime = string;

// ---------- Configurable catalogs ----------

export interface ChairCategory {
  id: string;
  name: string;
  active: boolean;
}

export interface WheelchairModel {
  id: string;
  name: string;
  manufacturer: string;
  categoryId: string;
  active: boolean;
}

export interface AccessoryType {
  id: string;
  name: string;
  active: boolean;
}

// ---------- Places ----------

export interface Department {
  id: string;
  name: string;
  active: boolean;
}

export interface Location {
  id: string;
  name: string;
  type: LocationType;
  /** Set when the location belongs to a department (e.g. a ward corridor). */
  departmentId: string | null;
  description: string | null;
  active: boolean;
}

// ---------- People ----------

export interface Patient {
  id: string;
  /** Internal institution identifier. Never a national ID number. */
  internalId: string;
  displayName: string;
  departmentId: string;
  active: boolean;
}

// ---------- Assets ----------

export interface Wheelchair {
  /** Immutable internal UUID. */
  id: string;
  /** Human-readable unique code printed on the label, e.g. "WC-000124". */
  assetCode: string;
  modelId: string;
  categoryId: string;
  seatWidthCm: number;
  seatDepthCm: number;
  footrestType: FootrestType;
  armrestType: ArmrestType;
  /** Used to compute age. Age itself is never stored. */
  acquisitionDate: IsoDate;
  serialNumber: string | null;
  accessoryIds: string[];
  notes: string | null;
  condition: Condition;
  lifecycle: LifecycleState;
  /** Where the chair was LAST REPORTED to be - not a real-time position. */
  lastReportedLocationId: string | null;
  lastReportedAt: IsoDateTime | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface Assignment {
  id: string;
  wheelchairId: string;
  patientId: string;
  startedAt: IsoDateTime;
  /** null = the assignment is still active. */
  endedAt: IsoDateTime | null;
  assignedBy: string;
}

export interface LocationEvent {
  id: string;
  wheelchairId: string;
  fromLocationId: string | null;
  toLocationId: string;
  at: IsoDateTime;
  actor: string;
  reason: string | null;
}

// ---------- API shapes ----------

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const WHEELCHAIR_SORT_FIELDS = [
  'assetCode',
  'acquisitionDate',
  'seatWidthCm',
  'seatDepthCm',
  'lastReportedAt',
] as const;
export type WheelchairSortField = (typeof WHEELCHAIR_SORT_FIELDS)[number];

export interface WheelchairQuery {
  /** Free text: asset code, serial number, model or manufacturer. */
  q?: string;
  statuses?: WheelchairStatus[];
  categoryId?: string;
  locationId?: string;
  /** Every listed accessory must be present on the chair. */
  accessoryIds?: string[];
  seatWidthMin?: number;
  seatWidthMax?: number;
  seatDepthMin?: number;
  seatDepthMax?: number;
  ageMinYears?: number;
  ageMaxYears?: number;
  sortBy?: WheelchairSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}
