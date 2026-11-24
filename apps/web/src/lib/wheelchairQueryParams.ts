import {
  WHEELCHAIR_SORT_FIELDS,
  WHEELCHAIR_STATUSES,
  type WheelchairQuery,
  type WheelchairSortField,
  type WheelchairStatus,
} from '@galgalook/shared';

/**
 * Converts between the list filters and the page URL (?q=...&status=...),
 * so filters survive refresh, back/forward and can be shared as a link.
 */

function toPositiveInt(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export function parseWheelchairQuery(params: URLSearchParams): WheelchairQuery {
  const query: WheelchairQuery = {};
  const q = params.get('q')?.trim();
  if (q) query.q = q;

  const statuses = params
    .getAll('status')
    .filter((s): s is WheelchairStatus => (WHEELCHAIR_STATUSES as readonly string[]).includes(s));
  if (statuses.length) query.statuses = statuses;

  const model = params.get('model');
  if (model) query.modelId = model;
  const sizes = params.getAll('size').filter(Boolean);
  if (sizes.length) query.seatSizeIds = sizes;
  const location = params.get('location');
  if (location) query.locationId = location;

  const sort = params.get('sort');
  if (sort && (WHEELCHAIR_SORT_FIELDS as readonly string[]).includes(sort)) {
    query.sortBy = sort as WheelchairSortField;
  }
  if (params.get('dir') === 'desc') query.sortDir = 'desc';

  const page = toPositiveInt(params.get('page'));
  if (page && page > 1) query.page = page;

  return query;
}

export function toSearchParams(query: WheelchairQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  for (const s of query.statuses ?? []) params.append('status', s);
  if (query.modelId) params.set('model', query.modelId);
  for (const s of query.seatSizeIds ?? []) params.append('size', s);
  if (query.locationId) params.set('location', query.locationId);
  if (query.sortBy && query.sortBy !== 'assetCode') params.set('sort', query.sortBy);
  if (query.sortDir === 'desc') params.set('dir', 'desc');
  if (query.page && query.page > 1) params.set('page', String(query.page));
  return params;
}

/** Number of active filters (ignores search text, sorting and paging). */
export function countActiveFilters(query: WheelchairQuery): number {
  let count = 0;
  if (query.statuses?.length) count++;
  if (query.modelId) count++;
  if (query.seatSizeIds?.length) count++;
  if (query.locationId) count++;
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
};
