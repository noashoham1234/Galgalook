import { formatSeatSize, type WheelchairQuery } from '@galgalook/shared';
import type { Catalogs } from '../api/types.ts';
import { statusLabels } from '../i18n/he.ts';

/** One removable tag shown above the results ("מידה: 45X40  ✕"). */
export interface FilterChip {
  key: string;
  label: string;
  /** Patch that removes just this filter from the query. */
  remove: Partial<WheelchairQuery>;
}

/** Removes one value from a multi-value filter; an empty list means "no filter". */
function without<T>(list: T[], value: T): T[] | undefined {
  const rest = list.filter((v) => v !== value);
  return rest.length ? rest : undefined;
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
    chips.push({
      key: `status-${status}`,
      label: `סטטוס: ${statusLabels[status]}`,
      remove: { statuses: without(query.statuses!, status) },
    });
  }
  if (query.modelId) {
    chips.push({ key: 'model', label: `דגם: ${nameOf(catalogs?.models, query.modelId)}`, remove: { modelId: undefined } });
  }
  for (const sizeId of query.seatSizeIds ?? []) {
    const size = catalogs?.seatSizes.find((s) => s.id === sizeId);
    chips.push({
      key: `size-${sizeId}`,
      label: `מידה: ${size ? formatSeatSize(size) : '…'}`,
      remove: { seatSizeIds: without(query.seatSizeIds!, sizeId) },
    });
  }
  if (query.privateOnly) {
    chips.push({ key: 'private', label: 'כיסאות פרטיים', remove: { privateOnly: undefined } });
  }
  if (query.patientLeft) {
    chips.push({ key: 'left', label: 'כיסאות של מטופלים שעזבו', remove: { patientLeft: undefined } });
  }
  if (query.locationId) {
    chips.push({
      key: 'location',
      label: `מיקום: ${nameOf(catalogs?.locations, query.locationId)}`,
      remove: { locationId: undefined },
    });
  }
  return chips;
}
