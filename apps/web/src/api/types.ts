import type {
  AccessoryType,
  ChairCategory,
  Department,
  Location,
  Paginated,
  Wheelchair,
  WheelchairFormValues,
  WheelchairModel,
  WheelchairQuery,
  WheelchairStatus,
} from '@galgalook/shared';

/** Catalog data used by filters and forms. */
export interface Catalogs {
  categories: ChairCategory[];
  models: WheelchairModel[];
  accessories: AccessoryType[];
  departments: Department[];
  locations: Location[];
}

/** One row in the wheelchair list (already joined with names for display). */
export interface WheelchairListItem {
  id: string;
  assetCode: string;
  status: WheelchairStatus;
  modelName: string;
  manufacturer: string;
  categoryName: string;
  seatWidthCm: number;
  seatDepthCm: number;
  ageYears: number;
  acquisitionDate: string;
  lastReportedLocationName: string | null;
  lastReportedAt: string | null;
  accessoryNames: string[];
}

export interface WheelchairDetail {
  wheelchair: Wheelchair;
  status: WheelchairStatus;
  model: WheelchairModel | null;
  category: ChairCategory | null;
  accessories: AccessoryType[];
  lastReportedLocation: Location | null;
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

export interface DepartmentCount {
  departmentId: string;
  departmentName: string;
  /** Chairs whose last reported location belongs to this department. */
  physicallyReported: number;
  /** Chairs actively assigned to patients of this department (wherever they are). */
  assignedToPatients: number;
}

export interface DashboardSummary {
  /** Chairs in working order: available + assigned (not in repair, not retired). */
  totalOperational: number;
  byStatus: Record<WheelchairStatus, number>;
  byDepartment: DepartmentCount[];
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
