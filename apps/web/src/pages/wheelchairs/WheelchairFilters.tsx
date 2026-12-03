import { formatSeatSize, type WheelchairQuery, type WheelchairStatus } from '@galgalook/shared';
import type { ReactNode } from 'react';
import type { Catalogs } from '../../api/types.ts';
import { statusLabels } from '../../i18n/he.ts';

type Update = (patch: Partial<WheelchairQuery>) => void;

/** The only status filters of the chair list (2026-12-02). */
export const LIST_STATUSES = ['available', 'assigned'] as const satisfies readonly WheelchairStatus[];

function toggle<T>(list: T[] | undefined, value: T): T[] | undefined {
  const current = list ?? [];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  return next.length ? next : undefined;
}

/** A pill-shaped checkbox, used for the status and seat-size choices. */
function ToggleChip({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-teal-500 ${
        checked ? 'border-teal-600 bg-teal-50 font-semibold text-teal-900' : 'border-navy-200 bg-white text-navy-800'
      }`}
    >
      <input type="checkbox" className="size-4 accent-teal-700" checked={checked} onChange={onChange} />
      {children}
    </label>
  );
}

/**
 * The chair-list filters (2026-12-02): "זמין / משויך" and the seat sizes – nothing else.
 * Without a status choice the list shows every chair except retired ones.
 */
export function ChairListFilters({
  query,
  catalogs,
  onChange,
  showSizes = true,
}: {
  query: WheelchairQuery;
  catalogs: Catalogs | undefined;
  onChange: Update;
  /** Phones show only "זמין / משויך" (after the 4R review). */
  showSizes?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:gap-x-8">
      <fieldset>
        <legend className="mb-2 font-medium text-navy-900">סטטוס</legend>
        <div className="flex flex-wrap gap-2">
          {LIST_STATUSES.map((status) => (
            <ToggleChip key={status} checked={query.statuses?.includes(status) ?? false} onChange={() => onChange({ statuses: toggle(query.statuses, status) })}>
              {statusLabels[status]}
            </ToggleChip>
          ))}
        </div>
      </fieldset>
      {showSizes ? (
        <fieldset>
          <legend className="mb-2 font-medium text-navy-900">מידה</legend>
        <div className="flex flex-wrap gap-2">
          {catalogs?.seatSizes.map((size) => (
            <ToggleChip
              key={size.id}
              checked={query.seatSizeIds?.includes(size.id) ?? false}
              onChange={() => onChange({ seatSizeIds: toggle(query.seatSizeIds, size.id) })}
            >
              <span className="ltr-nums">{formatSeatSize(size)}</span>
            </ToggleChip>
          ))}
        </div>
        </fieldset>
      ) : null}
    </div>
  );
}
