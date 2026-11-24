import type {
  AccessoryType,
  Condition,
  Department,
  LifecycleState,
  Location,
  LocationType,
  Paginated,
  SeatSize,
  Wheelchair,
  WheelchairFormValues,
  WheelchairModel,
  WheelchairQuery,
  WheelchairStatus,
} from '@galgalook/shared';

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
  displayName: string;
  departmentName: string;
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
  patient: AssignedPatientSummary | null;
  location: ChairLocationSummary | null;
}

/** One row in the wheelchair list (already joined with names for display). */
export interface WheelchairListItem extends ChairTitleParts {
  id: string;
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
}

export interface AssignmentView {
  id: string;
  patientDisplayName: string;
  patientInternalId: string;
  patientDepartmentName: string;
  startedAt: string;
  endedAt: string | null;
  assignedBy: string;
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
}

export interface LocationCount {
  locationId: string;
  name: string;
  chairs: number;
}

export interface DashboardSummary {
  /** Chairs in working order: available + assigned-and-ready (not in repair, not retired). */
  totalOperational: number;
  /** By displayed status. An assigned chair in repair counts under in_repair. */
  byStatus: Record<WheelchairStatus, number>;
  /** How many of the in_repair chairs are still assigned to a patient. */
  inRepairAssigned: number;
  /** Per department: chairs assigned to its patients (including those in repair). */
  byDepartment: LocationCount[];
  /** Per storage room: unassigned, non-retired chairs kept there (including those in repair). */
  byStorage: LocationCount[];
  recentMoves: LocationEventView[];
}

/**
 * The contract every data source implements. Phase 1 uses an in-browser
 * mock; Phase 2 adds an HTTP implementation against the NestJS API.
 * Screens depend on this interface only.
 */
export interface GalgaLookApi {
  getCatalogs(): Promise<Catalogs>;
  listWheelchairs(query: WheelchairQuery): Promise<Paginated<WheelchairListItem>>;
  getWheelchair(id: string): Promise<WheelchairDetail>;
  createWheelchair(values: WheelchairFormValues): Promise<Wheelchair>;
  updateWheelchair(id: string, values: WheelchairFormValues): Promise<Wheelchair>;
  getDashboard(): Promise<DashboardSummary>;
}

export class NotFoundError extends Error {
  constructor(message = 'Not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}
