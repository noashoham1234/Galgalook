import { WHEELCHAIR_STATUSES, type WheelchairQuery } from '@galgalook/shared';
import type { Catalogs } from '../../api/types.ts';
import { inputClass } from '../../components/ui.ts';
import { locationTypeLabels, statusLabels } from '../../i18n/he.ts';

type Update = (patch: Partial<WheelchairQuery>) => void;

function toggle<T>(list: T[] | undefined, value: T): T[] | undefined {
  const current = list ?? [];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  return next.length ? next : undefined;
}

function RangeInputs({
  legend,
  unit,
  min,
  max,
  onMin,
  onMax,
}: {
  legend: string;
  unit: string;
  min: number | undefined;
  max: number | undefined;
  onMin: (v: number | undefined) => void;
  onMax: (v: number | undefined) => void;
}) {
  const parse = (value: string) => (value === '' ? undefined : Math.max(0, Number(value)));
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium text-navy-900">
        {legend} <span className="font-normal text-navy-600">({unit})</span>
      </legend>
      <div className="flex items-center gap-2">
        <label className="sr-only" htmlFor={`${legend}-min`}>
          {legend} – מינימום
        </label>
        <input
          id={`${legend}-min`}
          type="number"
          inputMode="numeric"
          min={0}
          placeholder="מ־"
          className={inputClass}
          value={min ?? ''}
          onChange={(e) => onMin(parse(e.target.value))}
        />
        <span aria-hidden="true" className="text-navy-500">
          –
        </span>
        <label className="sr-only" htmlFor={`${legend}-max`}>
          {legend} – מקסימום
        </label>
        <input
          id={`${legend}-max`}
          type="number"
          inputMode="numeric"
          min={0}
          placeholder="עד"
          className={inputClass}
          value={max ?? ''}
          onChange={(e) => onMax(parse(e.target.value))}
        />
      </div>
    </fieldset>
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
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="filter-category" className="font-medium text-navy-900">
          קטגוריה
        </label>
        <select
          id="filter-category"
          className={inputClass}
          value={query.categoryId ?? ''}
          onChange={(e) => onChange({ categoryId: e.target.value || undefined })}
        >
          <option value="">כל הקטגוריות</option>
          {catalogs?.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="filter-location" className="font-medium text-navy-900">
          מיקום מדווח אחרון
        </label>
        <select
          id="filter-location"
          className={inputClass}
          value={query.locationId ?? ''}
          onChange={(e) => onChange({ locationId: e.target.value || undefined })}
        >
          <option value="">כל המיקומים</option>
          {catalogs?.locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({locationTypeLabels[l.type]})
            </option>
          ))}
        </select>
      </div>

      <RangeInputs
        legend="רוחב מושב"
        unit='ס"מ'
        min={query.seatWidthMin}
        max={query.seatWidthMax}
        onMin={(v) => onChange({ seatWidthMin: v })}
        onMax={(v) => onChange({ seatWidthMax: v })}
      />
      <RangeInputs
        legend="עומק מושב"
        unit='ס"מ'
        min={query.seatDepthMin}
        max={query.seatDepthMax}
        onMin={(v) => onChange({ seatDepthMin: v })}
        onMax={(v) => onChange({ seatDepthMax: v })}
      />
      <RangeInputs
        legend="גיל הכיסא"
        unit="שנים"
        min={query.ageMinYears}
        max={query.ageMaxYears}
        onMin={(v) => onChange({ ageMinYears: v })}
        onMax={(v) => onChange({ ageMaxYears: v })}
      />

      <fieldset className="sm:col-span-2 lg:col-span-3">
        <legend className="mb-2 font-medium text-navy-900">אביזרים (כל האביזרים שנבחרו)</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {catalogs?.accessories.map((a) => (
            <label key={a.id} className="flex min-h-11 cursor-pointer items-center gap-2 text-navy-800">
              <input
                type="checkbox"
                className="size-5 accent-teal-700"
                checked={query.accessoryIds?.includes(a.id) ?? false}
                onChange={() => onChange({ accessoryIds: toggle(query.accessoryIds, a.id) })}
              />
              {a.name}
            </label>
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
        {WHEELCHAIR_STATUSES.map((status) => {
          const checked = query.statuses?.includes(status) ?? false;
          return (
            <label
              key={status}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-teal-500 ${
                checked ? 'border-teal-600 bg-teal-50 font-semibold text-teal-900' : 'border-navy-200 bg-white text-navy-800'
              }`}
            >
              <input
                type="checkbox"
                className="size-4 accent-teal-700"
                checked={checked}
                onChange={() => onChange({ statuses: toggle(query.statuses, status) })}
              />
              {statusLabels[status]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
