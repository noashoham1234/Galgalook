import { formatSeatSize, WHEELCHAIR_STATUSES, type WheelchairQuery } from '@galgalook/shared';
import type { ReactNode } from 'react';
import type { Catalogs } from '../../api/types.ts';
import { inputClass } from '../../components/ui.ts';
import { statusLabels } from '../../i18n/he.ts';

type Update = (patch: Partial<WheelchairQuery>) => void;

function toggle<T>(list: T[] | undefined, value: T): T[] | undefined {
  const current = list ?? [];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  return next.length ? next : undefined;
}

/** A pill-shaped checkbox, used for status and seat-size choices. */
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

export function WheelchairFilters({
  query,
  catalogs,
  onChange,
}: {
  query: WheelchairQuery;
  catalogs: Catalogs | undefined;
  onChange: Update;
}) {
  const departments = catalogs?.locations.filter((l) => l.type === 'department') ?? [];
  const storageRooms = catalogs?.locations.filter((l) => l.type === 'storage') ?? [];

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="filter-model" className="font-medium text-navy-900">
          דגם
        </label>
        <select
          id="filter-model"
          className={inputClass}
          value={query.modelId ?? ''}
          onChange={(e) => onChange({ modelId: e.target.value || undefined })}
        >
          <option value="">כל הדגמים</option>
          {catalogs?.models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="filter-location" className="font-medium text-navy-900">
          מיקום
        </label>
        <select
          id="filter-location"
          className={inputClass}
          aria-describedby="filter-location-hint"
          value={query.locationId ?? ''}
          onChange={(e) => onChange({ locationId: e.target.value || undefined })}
        >
          <option value="">כל המיקומים</option>
          <optgroup label="מחלקות">
            {departments.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="מחסנים">
            {storageRooms.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </optgroup>
        </select>
        <p id="filter-location-hint" className="text-sm text-navy-600">
          מחלקה: כיסאות של מטופלי המחלקה. מחסן: כיסאות לא משויכים שנמצאים בו.
        </p>
      </div>

      <fieldset className="sm:col-span-2">
        <legend className="mb-2 font-medium text-navy-900">
          מידה <span className="font-normal text-navy-600">(רוחב X עומק, ס"מ)</span>
        </legend>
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
    </div>
  );
}

/** Status toggle buttons – always visible above the advanced filters. */
export function StatusFilter({ query, onChange }: { query: WheelchairQuery; onChange: Update }) {
  return (
    <fieldset>
      <legend className="mb-2 font-medium text-navy-900">סטטוס</legend>
      <div className="flex flex-wrap gap-2">
        {WHEELCHAIR_STATUSES.map((status) => (
          <ToggleChip
            key={status}
            checked={query.statuses?.includes(status) ?? false}
            onChange={() => onChange({ statuses: toggle(query.statuses, status) })}
          >
            {statusLabels[status]}
          </ToggleChip>
        ))}
      </div>
    </fieldset>
  );
}
