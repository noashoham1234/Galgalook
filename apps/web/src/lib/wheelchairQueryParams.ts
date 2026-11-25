import type { WheelchairQuery } from '@galgalook/shared';
import { parseWheelchairQuery, toWheelchairSearchParams } from '@galgalook/shared';

/** The page URL uses the same query format as the API (see @galgalook/shared wheelchair-query). */
export { parseWheelchairQuery };
export const toSearchParams = toWheelchairSearchParams;

/** Number of active filters (ignores search text, sorting and paging). */
export function countActiveFilters(query: WheelchairQuery): number {
  let count = 0;
  if (query.statuses?.length) count++;
  if (query.modelId) count++;
  if (query.seatSizeIds?.length) count++;
  if (query.locationId) count++;
  if (query.patientLeft) count++;
  return count;
}

/** Filters hidden behind "סינון מתקדם" (everything except search, status and sort). */
export function countAdvancedFilters(query: WheelchairQuery): number {
  return countActiveFilters({ ...query, statuses: undefined });
}

/** Patch that clears every filter and the search, but keeps the sort. */
export const CLEAR_ALL_FILTERS: Partial<WheelchairQuery> = {
  q: undefined,
  statuses: undefined,
  modelId: undefined,
  seatSizeIds: undefined,
  locationId: undefined,
  patientLeft: undefined,
};
