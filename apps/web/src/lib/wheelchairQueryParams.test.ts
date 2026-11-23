import { describe, expect, it } from 'vitest';
import { countActiveFilters, parseWheelchairQuery, toSearchParams } from './wheelchairQueryParams.ts';

describe('wheelchair query <-> URL', () => {
  it('round-trips a full query', () => {
    const query = {
      q: 'WC-0001',
      statuses: ['available' as const, 'assigned' as const],
      categoryId: 'cat-tilt',
      locationId: 'loc-store-main',
      accessoryIds: ['acc-belt'],
      seatWidthMin: 40,
      seatWidthMax: 48,
      ageMaxYears: 5,
      sortBy: 'seatWidthCm' as const,
      sortDir: 'desc' as const,
      page: 3,
    };
    expect(parseWheelchairQuery(toSearchParams(query))).toEqual(query);
  });

  it('ignores unknown statuses, bad numbers and invalid sort fields', () => {
    const params = new URLSearchParams('status=flying&wmin=abc&sort=hack&page=-2');
    expect(parseWheelchairQuery(params)).toEqual({});
  });

  it('keeps default values out of the URL', () => {
    expect(toSearchParams({ sortBy: 'assetCode', sortDir: 'asc', page: 1 }).toString()).toBe('');
  });

  it('counts active filters but not search text', () => {
    expect(countActiveFilters({ q: 'abc' })).toBe(0);
    expect(countActiveFilters({ statuses: ['available'], seatWidthMin: 40, seatWidthMax: 50 })).toBe(3);
  });
});
