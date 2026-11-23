import { describe, expect, it } from 'vitest';
import type { Catalogs } from '../api/types.ts';
import { buildFilterChips } from './activeFilters.ts';
import { countAdvancedFilters } from './wheelchairQueryParams.ts';

const catalogs = {
  categories: [{ id: 'cat-tilt', name: 'טילט', active: true }],
  accessories: [
    { id: 'acc-belt', name: 'חגורת בטיחות', active: true },
    { id: 'acc-tray', name: 'מגש', active: true },
  ],
  locations: [],
  models: [],
  departments: [],
} as unknown as Catalogs;

describe('active filter chips', () => {
  it('creates one chip per status/accessory and one per range', () => {
    const chips = buildFilterChips(
      {
        statuses: ['available', 'assigned'],
        categoryId: 'cat-tilt',
        seatWidthMin: 42,
        seatWidthMax: 46,
        ageMaxYears: 5,
        accessoryIds: ['acc-belt', 'acc-tray'],
      },
      catalogs,
    );
    expect(chips.map((c) => c.label)).toEqual([
      'סטטוס: זמין',
      'סטטוס: משויך',
      'קטגוריה: טילט',
      'רוחב מושב: 42–46 ס"מ',
      'גיל: עד 5 שנים',
      'אביזר: חגורת בטיחות',
      'אביזר: מגש',
    ]);
  });

  it('removing a chip removes only that value', () => {
    const chips = buildFilterChips({ statuses: ['available', 'assigned'], accessoryIds: ['acc-belt'] }, catalogs);
    expect(chips[0]!.remove).toEqual({ statuses: ['assigned'] });
    expect(chips[2]!.remove).toEqual({ accessoryIds: undefined });
  });

  it('counts only advanced filters behind the "סינון מתקדם" button', () => {
    expect(countAdvancedFilters({ statuses: ['available'], q: 'x' })).toBe(0);
    expect(countAdvancedFilters({ statuses: ['available'], categoryId: 'c', seatWidthMin: 40 })).toBe(2);
  });
});
