import {
  WHEELCHAIR_SORT_FIELDS,
  WHEELCHAIR_STATUSES,
  type WheelchairQuery,
  type WheelchairSortField,
  type WheelchairStatus,
} from './domain.ts';

/**
 * Converts between the chair-list filters and a query string (?q=...&status=...).
 * Used by the web app for its page URL (filters survive refresh and can be shared)
 * and as the format of GET /api/v1/wheelchairs, so both sides read it the same way.
 */

/** Chairs per page when not given, and the most one request may ask for. */
export const DEFAULT_PAGE_SIZE = 12;
export const MAX_PAGE_SIZE = 100;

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
  if (params.get('left') === '1') query.patientLeft = true;
  if (params.get('own') === 'private') query.privateOnly = true;
  if (params.get('active') === '1') query.hideRetired = true;
  const mine = params.getAll('dept').filter(Boolean);
  if (mine.length) query.myDepartmentIds = mine;

  const sort = params.get('sort');
  if (sort && (WHEELCHAIR_SORT_FIELDS as readonly string[]).includes(sort)) {
    query.sortBy = sort as WheelchairSortField;
  }
  if (params.get('dir') === 'desc') query.sortDir = 'desc';

  const page = toPositiveInt(params.get('page'));
  if (page && page > 1) query.page = page;
  const pageSize = toPositiveInt(params.get('pageSize'));
  if (pageSize) query.pageSize = Math.min(pageSize, MAX_PAGE_SIZE);

  return query;
}

export function toWheelchairSearchParams(query: WheelchairQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  for (const s of query.statuses ?? []) params.append('status', s);
  if (query.modelId) params.set('model', query.modelId);
  for (const s of query.seatSizeIds ?? []) params.append('size', s);
  if (query.locationId) params.set('location', query.locationId);
  if (query.patientLeft) params.set('left', '1');
  if (query.privateOnly) params.set('own', 'private');
  if (query.hideRetired) params.set('active', '1');
  for (const d of query.myDepartmentIds ?? []) params.append('dept', d);
  if (query.sortBy && query.sortBy !== 'assetCode') params.set('sort', query.sortBy);
  if (query.sortDir === 'desc') params.set('dir', 'desc');
  if (query.page && query.page > 1) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  return params;
}
