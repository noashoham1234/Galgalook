import { describe, expect, it } from 'vitest';
import { countActiveFilters, parseWheelchairQuery, toSearchParams } from './wheelchairQueryParams.ts';

describe('wheelchair query <-> URL', () => {
  it('round-trips a full query', () => {
    const query = {
      q: 'WC-0001',
      statuses: ['available' as const, 'assigned' as const],
      modelId: 'model-tis',
      seatSizeIds: ['size-45x40', 'size-55x40'],
      locationId: 'loc-store-physio',
      sortBy: 'seatSize' as const,
      sortDir: 'desc' as const,
      page: 3,
    };
    expect(parseWheelchairQuery(toSearchParams(query))).toEqual(query);
  });

  it('ignores unknown statuses, invalid sort fields and bad page numbers', () => {
    const params = new URLSearchParams('status=flying&sort=hack&page=-2');
    expect(parseWheelchairQuery(params)).toEqual({});
  });

  it('keeps default values out of the URL', () => {
    expect(toSearchParams({ sortBy: 'assetCode', sortDir: 'asc', page: 1 }).toString()).toBe('');
  });

  it('counts active filters but not search text', () => {
    expect(countActiveFilters({ q: 'abc' })).toBe(0);
    expect(countActiveFilters({ statuses: ['available'], seatSizeIds: ['a', 'b'], locationId: 'l' })).toBe(3);
  });
});
