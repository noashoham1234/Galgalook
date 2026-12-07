import type {
  AccessoryType,
  Condition,
  Department,
  LifecycleState,
  Location,
  LocationType,
  SeatSize,
  Wheelchair,
  WheelchairModel,
  WheelchairStatus,
  ChairOwnership,
} from './domain.ts';
import type { RepairView } from './repairs.ts';

/**
 * Shapes the API returns (and the in-browser demo API imitates).
 * Shared by apps/api and apps/web so both sides agree.
 */

/** Catalog data used by filters and forms. */
export interface Catalogs {
  /** Sorted by `sortOrder`. */
  models: WheelchairModel[];
  /** Sorted from small to large (width, then depth). */
  seatSizes: SeatSize[];
  accessories: AccessoryType[];
  departments: Department[];
  locations: Location[];
}

/** The patient a chair is assigned to, as shown in titles. */
export interface AssignedPatientSummary {
  id: string;
  /** "שם משפחה שם פרטי" */
  displayName: string;
  departmentName: string;
  /** Not left the institution (a chair of a patient who left goes to a chain without asking for them). */
  active: boolean;
}

/** The derived location of a chair (patient's department, or its storage room). */
export interface ChairLocationSummary {
  id: string;
  name: string;
  type: LocationType;
}

/** Everything needed to build a chair title (see lib/chairTitle.ts). */
export interface ChairTitleParts {
  assetCode: string;
  lifecycle: LifecycleState;
  condition: Condition;
  /** The title needs only the name and the department. */
  patient: Pick<AssignedPatientSummary, 'displayName' | 'departmentName'> | null;
  location: ChairLocationSummary | null;
  /** "פרטי" is shown as a tag next to the title (4R-e). */
  ownership?: ChairOwnership;
}

/** One row in the wheelchair list (already joined with names for display). */
export interface WheelchairListItem extends ChairTitleParts {
  id: string;
  patient: AssignedPatientSummary | null;
  ownership: ChairOwnership;
  status: WheelchairStatus;
  modelName: string;
  /** e.g. "45X40" */
  seatSizeLabel: string;
}

export interface WheelchairDetail {
  wheelchair: Wheelchair;
  status: WheelchairStatus;
  model: WheelchairModel | null;
  seatSize: SeatSize | null;
  accessories: AccessoryType[];
  /** Derived: the patient's department when assigned, else the storage room; null when retired. */
  location: Location | null;
  /**
   * Patient details. In Phase 2 these will only be returned to roles
   * that are allowed to see patient-identifiable data.
   */
  currentAssignment: AssignmentView | null;
  assignmentHistory: AssignmentView[];
  locationHistory: LocationEventView[];
  /** Repairs, newest first (Phase 4b). */
  repairs: RepairView[];
  /** Token of the QR label link (/c/<token>). Changes when a physio manager replaces the label. */
  qrToken: string;
}

export interface AssignmentView {
  id: string;
  patientId: string;
  patientDisplayName: string;
  patientDepartmentName: string;
  /** The patient left the institution ("עזב/ה את המוסד"). */
  patientLeft: boolean;
  startedAt: string;
  endedAt: string | null;
  assignedBy: string;
  /** Who ended it (return / replacement); null while active or unknown. */
  endedBy: string | null;
  /** Optional note written when the chair was assigned. */
  startNote: string | null;
  /** Optional note written when the chair came back (or what needs repair). */
  endNote: string | null;
  /** The answer at the return: fine or needs repair (null while active / for old data). */
  endCondition: Condition | null;
}

export interface LocationEventView {
  id: string;
  wheelchairId: string;
  assetCode: string;
  fromLocationName: string | null;
  toLocationName: string;
  at: string;
  actor: string;
  reason: string | null;
  modelName: string | null;
  seatSizeLabel: string | null;
  /** The patient the chair left at this move / reached by it (from the assignments that ended / started then). */
  fromPatientName: string | null;
  toPatientName: string | null;
}

export interface LocationCount {
  locationId: string;
  name: string;
  /** The place color (dot next to the name). */
  color: string;
  chairs: number;
  /** The same chairs per model id (models without chairs are omitted). */
  byModel: Record<string, number>;
  /** Departments: patients "במוסד" (the dashed line of the department chart, 2026-12-07). */
  patients?: number;
  /** Storage rooms: free chairs ("זמין") kept there. */
  available?: number;
}

/** "מה דורש טיפול היום" and the repair line of the dashboard (2026-12-07). */
export interface DashboardRepairs {
  /** Average days of the repairs closed in the last 90 days (cancelled ones excluded); null = none. */
  averageDays: number | null;
  /** Chairs in repair for more than 14 days now. */
  overdue: number;
  /** The chair in repair the longest (when over 14 days). */
  oldest: { wheelchairId: string; assetCode: string; days: number } | null;
}

export const REPAIR_OVERDUE_DAYS = 14;
export const REPAIR_AVERAGE_WINDOW_DAYS = 90;

export interface DashboardSummary {
  /** Chairs in working order: available + assigned-and-ready (not in repair, not retired). */
  totalOperational: number;
  /** By displayed status. An assigned chair in repair counts under in_repair. */
  byStatus: Record<WheelchairStatus, number>;
  /** How many of the in_repair chairs are still assigned to a patient. */
  inRepairAssigned: number;
  /** Chairs still assigned to a patient who left the institution (to bring back to storage). */
  leftPatientChairs: number;
  /** Models in catalog order – the fixed color order of the per-model chart. */
  models: Array<{ id: string; name: string }>;
  /** Per department: chairs assigned to its patients (including those in repair). */
  byDepartment: LocationCount[];
  /** Per storage room: unassigned, non-retired chairs kept there (including those in repair). */
  byStorage: LocationCount[];
  recentMoves: LocationEventView[];
  /**
   * Active chair requests (open + ordered) the viewer may see – a physiotherapist
   * only their own (Phase 4e) – and how many of them are urgent.
   */
  openRequests: number;
  urgentRequests: number;
  /** Private chairs (4R-e, not retired): never in the counts above – their own card (2026-12-07). */
  privateChairs: number;
  repairs: DashboardRepairs;
  /** Patients waiting for a chair ("ממתין/ה לכיסא"), per department with any. */
  waitingByDepartment: Array<{ departmentId: string; locationId: string; name: string; color: string; count: number }>;
  /** Seat sizes in order (the columns of "מלאי פנוי לפי דגם ומידה"). */
  seatSizes: Array<{ id: string; label: string }>;
  /** Free institution chairs per model + size (only pairs with at least one). */
  freeStock: Array<{ modelId: string; seatSizeId: string; count: number }>;
}
