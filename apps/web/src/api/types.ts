import type {
  Catalogs,
  DashboardSummary,
  Paginated,
  QrLabelChair,
  QrLookupResult,
  QrRotateResult,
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
export interface WheelitApi {
  getCatalogs(): Promise<Catalogs>;
  listWheelchairs(query: WheelchairQuery): Promise<Paginated<WheelchairListItem>>;
  getWheelchair(id: string): Promise<WheelchairDetail>;
  /** `requestId`: the waiting chair request the new chair answers (2026-12-17). */
  createWheelchair(values: WheelchairFormValues & { requestId?: string | null }): Promise<Wheelchair>;
  updateWheelchair(id: string, values: WheelchairFormValues): Promise<Wheelchair>;
  /** Physio manager only. A chair that is assigned to a patient cannot be retired. */
  retireWheelchair(id: string, reason: string): Promise<Wheelchair>;
  getDashboard(): Promise<DashboardSummary>;
  /** A scanned label token → the chair id. Unknown token → NotFoundError (QR_NOT_FOUND_MESSAGE). */
  findWheelchairByQrToken(token: string): Promise<QrLookupResult>;
  /** "החלפת ברקוד" (physio manager only): a new token; the old label stops working. */
  rotateWheelchairQr(id: string): Promise<QrRotateResult>;
  /** Chair codes + tokens for QR labels, in chair-code order (needs labels.print). Unknown ids are skipped. */
  getQrLabels(ids: string[]): Promise<QrLabelChair[]>;
}

export class NotFoundError extends Error {
  constructor(message = 'Not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}
