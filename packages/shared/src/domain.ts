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

/**
 * The only kinds of places a chair can be:
 * - department: every department is also a location. A chair assigned to a
 *   patient is in the patient's department (derived, never stored).
 * - storage: where unassigned chairs are kept. Chosen when a chair is added
 *   or returned from a patient.
 */
export const LOCATION_TYPES = ['department', 'storage'] as const;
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

/** The chair type ("דגם"), e.g. ריקליינר, TIS. A catalog, extendable without code changes. */
export interface WheelchairModel {
  id: string;
  name: string;
  /** Display order in lists and filters. */
  sortOrder: number;
  active: boolean;
}

/** One seat size ("מידה") from a closed, extendable list, e.g. 45X40 (width X depth, cm). */
export interface SeatSize {
  id: string;
  widthCm: number;
  depthCm: number;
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
  /** Set for department locations (each department has exactly one); null for storage rooms. */
  departmentId: string | null;
  /** Optional, e.g. "2", "קרקע", "מינוס 1". */
  floor: string | null;
  /** Palette color, e.g. "#c62828" (see place-colors.ts). */
  color: string;
  active: boolean;
}

// ---------- People ----------

export interface Patient {
  id: string;
  /** Hebrew first name; null only when the English one was entered (each name part in at least one language). */
  firstName: string | null;
  /** Displayed first: "שם משפחה שם פרטי" (formatPatientName). */
  lastName: string | null;
  firstNameEn?: string | null;
  lastNameEn?: string | null;
  departmentId: string;
  active: boolean;
}

// ---------- Assets ----------

/** "של המוסד" / "פרטי" (4R-e). */
export const CHAIR_OWNERSHIPS = ['institution', 'private'] as const;
export type ChairOwnership = (typeof CHAIR_OWNERSHIPS)[number];

export interface Wheelchair {
  /** Immutable internal UUID. */
  id: string;
  /** Human-readable unique code printed on the label, e.g. "WC-124". */
  assetCode: string;
  modelId: string;
  seatSizeId: string;
  /** Optional details (hidden from the list, shown on the chair page). */
  manufacturer: string | null;
  footrestType: FootrestType | null;
  armrestType: ArmrestType | null;
  /** Used to compute age. Age itself is never stored. Optional. */
  acquisitionDate: IsoDate | null;
  serialNumber: string | null;
  accessoryIds: string[];
  notes: string | null;
  condition: Condition;
  lifecycle: LifecycleState;
  /**
   * The storage room of an UNASSIGNED chair (a location of type "storage").
   * null while the chair is assigned: its location is then derived from the
   * patient's department (see `deriveChairLocationId`), so the two can never contradict.
   */
  storageLocationId: string | null;
  /** "של המוסד" or "פרטי" (a private chair is only ever with its owner). */
  ownership: ChairOwnership;
  ownerPatientId: string | null;
  /** Set when the chair was retired ("הוצא משימוש"). */
  retiredAt: IsoDateTime | null;
  retirementReason: string | null;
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

/**
 * Movement history. Written when a chair is added to a storage room, assigned
 * (storage -> patient's department), returned (department -> chosen storage)
 * or moved between storage rooms.
 */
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

export const WHEELCHAIR_SORT_FIELDS = ['assetCode', 'seatSize'] as const;
export type WheelchairSortField = (typeof WHEELCHAIR_SORT_FIELDS)[number];

export interface WheelchairQuery {
  /** Free text: asset code, serial number, model or manufacturer. */
  q?: string;
  statuses?: WheelchairStatus[];
  modelId?: string;
  /** Any of the listed seat sizes. */
  seatSizeIds?: string[];
  /**
   * A department location -> chairs assigned to patients of that department.
   * A storage location -> unassigned (non-retired) chairs kept there.
   */
  locationId?: string;
  /** Only chairs still assigned to a patient who left the institution ("עזב/ה את המוסד"). */
  patientLeft?: boolean;
  /** Only private chairs ("כיסאות פרטיים", the dashboard card of 2026-12-07; URL `own=private`). */
  privateOnly?: boolean;
  /**
   * The chair list (2026-12-02): no retired chairs, except the exact code match of a number
   * search (a retired chair is still found by its code).
   */
  hideRetired?: boolean;
  /**
   * "המחלקות שלי" (2026-12-01): hide chairs that are in OTHER departments (assigned to
   * patients there). Chairs in storage rooms and retired chairs stay – they belong to no department.
   */
  myDepartmentIds?: string[];
  sortBy?: WheelchairSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}
