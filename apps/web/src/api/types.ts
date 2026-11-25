import type {
  Catalogs,
  DashboardSummary,
  Paginated,
  Wheelchair,
  WheelchairDetail,
  WheelchairFormValues,
  WheelchairListItem,
  WheelchairQuery,
} from '@galgalook/shared';

export type {
  AssignedPatientSummary,
  AssignmentView,
  Catalogs,
  ChairLocationSummary,
  ChairTitleParts,
  DashboardSummary,
  LocationCount,
  LocationEventView,
  WheelchairDetail,
  WheelchairListItem,
} from '@galgalook/shared';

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
  /** Physio manager only. A chair that is assigned to a patient cannot be retired. */
  retireWheelchair(id: string, reason: string): Promise<Wheelchair>;
  getDashboard(): Promise<DashboardSummary>;
}

export class NotFoundError extends Error {
  constructor(message = 'Not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}
