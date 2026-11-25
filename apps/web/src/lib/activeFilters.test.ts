import { describe, expect, it } from 'vitest';
import type { Catalogs } from '../api/types.ts';
import { buildFilterChips } from './activeFilters.ts';
import { countAdvancedFilters } from './wheelchairQueryParams.ts';

const catalogs = {
  models: [{ id: 'model-tis', name: 'TIS', sortOrder: 3, active: true }],
  seatSizes: [
    { id: 'size-45x40', widthCm: 45, depthCm: 40, active: true },
    { id: 'size-45x45', widthCm: 45, depthCm: 45, active: true },
  ],
  locations: [{ id: 'loc-sapir', name: 'ספיר', type: 'department', departmentId: 'dep-sapir', floor: null, color: '#1a3d9e', active: true }],
  accessories: [],
  departments: [],
} satisfies Catalogs;

describe('active filter chips', () => {
  it('creates one chip per status and per size, and one for model and location', () => {
    const chips = buildFilterChips(
      {
        statuses: ['available', 'assigned'],
        modelId: 'model-tis',
        seatSizeIds: ['size-45x40', 'size-45x45'],
        locationId: 'loc-sapir',
      },
      catalogs,
    );
    expect(chips.map((c) => c.label)).toEqual([
      'סטטוס: זמין',
      'סטטוס: משויך',
      'דגם: TIS',
      'מידה: 45X40',
      'מידה: 45X45',
      'מיקום: ספיר',
    ]);
  });

  it('removing a chip removes only that value', () => {
    const chips = buildFilterChips({ statuses: ['available', 'assigned'], seatSizeIds: ['size-45x40'] }, catalogs);
    expect(chips[0]!.remove).toEqual({ statuses: ['assigned'] });
    expect(chips[2]!.remove).toEqual({ seatSizeIds: undefined });
  });

  it('counts only advanced filters behind the "סינון מתקדם" button', () => {
    expect(countAdvancedFilters({ statuses: ['available'], q: 'x' })).toBe(0);
    expect(countAdvancedFilters({ statuses: ['available'], modelId: 'm', seatSizeIds: ['a', 'b'], locationId: 'l' })).toBe(3);
  });
});
