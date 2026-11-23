import type { WheelchairQuery } from '@galgalook/shared';
import type { Catalogs } from '../api/types.ts';
import { common, statusLabels } from '../i18n/he.ts';

/** One removable tag shown above the results ("רוחב מושב: 42–46 ס"מ  ✕"). */
export interface FilterChip {
  key: string;
  label: string;
  /** Patch that removes just this filter from the query. */
  remove: Partial<WheelchairQuery>;
}

function rangeLabel(min: number | undefined, max: number | undefined, unit: string): string {
  if (min !== undefined && max !== undefined) return `${min}–${max} ${unit}`;
  if (min !== undefined) return `מ־${min} ${unit}`;
  return `עד ${max} ${unit}`;
}

/**
 * Builds the list of active-filter tags in a stable order.
 * Search text is included so every active narrowing of the list is visible.
 */
export function buildFilterChips(query: WheelchairQuery, catalogs: Catalogs | undefined): FilterChip[] {
  const chips: FilterChip[] = [];
  const nameOf = (items: { id: string; name: string }[] | undefined, id: string) =>
    items?.find((x) => x.id === id)?.name ?? '…';

  if (query.q) chips.push({ key: 'q', label: `חיפוש: ${query.q}`, remove: { q: undefined } });

  for (const status of query.statuses ?? []) {
    const rest = query.statuses!.filter((s) => s !== status);
    chips.push({
      key: `status-${status}`,
      label: `סטטוס: ${statusLabels[status]}`,
      remove: { statuses: rest.length ? rest : undefined },
    });
  }
  if (query.categoryId) {
    chips.push({
      key: 'category',
      label: `קטגוריה: ${nameOf(catalogs?.categories, query.categoryId)}`,
      remove: { categoryId: undefined },
    });
  }
  if (query.locationId) {
    chips.push({
      key: 'location',
      label: `מיקום: ${nameOf(catalogs?.locations, query.locationId)}`,
      remove: { locationId: undefined },
    });
  }
  if (query.seatWidthMin !== undefined || query.seatWidthMax !== undefined) {
    chips.push({
      key: 'width',
      label: `רוחב מושב: ${rangeLabel(query.seatWidthMin, query.seatWidthMax, common.cm)}`,
      remove: { seatWidthMin: undefined, seatWidthMax: undefined },
    });
  }
  if (query.seatDepthMin !== undefined || query.seatDepthMax !== undefined) {
    chips.push({
      key: 'depth',
      label: `עומק מושב: ${rangeLabel(query.seatDepthMin, query.seatDepthMax, common.cm)}`,
      remove: { seatDepthMin: undefined, seatDepthMax: undefined },
    });
  }
  if (query.ageMinYears !== undefined || query.ageMaxYears !== undefined) {
    chips.push({
      key: 'age',
      label: `גיל: ${rangeLabel(query.ageMinYears, query.ageMaxYears, 'שנים')}`,
      remove: { ageMinYears: undefined, ageMaxYears: undefined },
    });
  }
  for (const id of query.accessoryIds ?? []) {
    const rest = query.accessoryIds!.filter((a) => a !== id);
    chips.push({
      key: `acc-${id}`,
      label: `אביזר: ${nameOf(catalogs?.accessories, id)}`,
      remove: { accessoryIds: rest.length ? rest : undefined },
    });
  }
  return chips;
}
