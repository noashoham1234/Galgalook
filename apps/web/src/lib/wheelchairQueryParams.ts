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

const NUMBER_KEYS = [
  ['seatWidthMin', 'wmin'],
  ['seatWidthMax', 'wmax'],
  ['seatDepthMin', 'dmin'],
  ['seatDepthMax', 'dmax'],
  ['ageMinYears', 'amin'],
  ['ageMaxYears', 'amax'],
] as const satisfies ReadonlyArray<readonly [keyof WheelchairQuery, string]>;

function toNumber(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export function parseWheelchairQuery(params: URLSearchParams): WheelchairQuery {
  const query: WheelchairQuery = {};
  const q = params.get('q')?.trim();
  if (q) query.q = q;

  const statuses = params
    .getAll('status')
    .filter((s): s is WheelchairStatus => (WHEELCHAIR_STATUSES as readonly string[]).includes(s));
  if (statuses.length) query.statuses = statuses;

  const category = params.get('category');
  if (category) query.categoryId = category;
  const location = params.get('location');
  if (location) query.locationId = location;

  const accessories = params.getAll('acc').filter(Boolean);
  if (accessories.length) query.accessoryIds = accessories;

  for (const [key, param] of NUMBER_KEYS) {
    const n = toNumber(params.get(param));
    if (n !== undefined) query[key] = n;
  }

  const sort = params.get('sort');
  if (sort && (WHEELCHAIR_SORT_FIELDS as readonly string[]).includes(sort)) {
    query.sortBy = sort as WheelchairSortField;
  }
  if (params.get('dir') === 'desc') query.sortDir = 'desc';

  const page = toNumber(params.get('page'));
  if (page && Number.isInteger(page) && page > 1) query.page = page;

  return query;
}

export function toSearchParams(query: WheelchairQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  for (const s of query.statuses ?? []) params.append('status', s);
  if (query.categoryId) params.set('category', query.categoryId);
  if (query.locationId) params.set('location', query.locationId);
  for (const a of query.accessoryIds ?? []) params.append('acc', a);
  for (const [key, param] of NUMBER_KEYS) {
    const v = query[key];
    if (v !== undefined) params.set(param, String(v));
  }
  if (query.sortBy && query.sortBy !== 'assetCode') params.set('sort', query.sortBy);
  if (query.sortDir === 'desc') params.set('dir', 'desc');
  if (query.page && query.page > 1) params.set('page', String(query.page));
  return params;
}

/** Number of active filters (ignores search text, sorting and paging). */
export function countActiveFilters(query: WheelchairQuery): number {
  let count = 0;
  if (query.statuses?.length) count++;
  if (query.categoryId) count++;
  if (query.locationId) count++;
  if (query.accessoryIds?.length) count++;
  for (const [key] of NUMBER_KEYS) if (query[key] !== undefined) count++;
  return count;
}

/** Filters hidden behind "סינון מתקדם" (everything except search, status and sort). */
export function countAdvancedFilters(query: WheelchairQuery): number {
  return countActiveFilters({ ...query, statuses: undefined });
}
