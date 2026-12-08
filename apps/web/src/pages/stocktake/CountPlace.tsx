import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { Field } from '../../components/Field.tsx';
import { buttonClass, inputClass } from '../../components/ui.ts';

/**
 * "סופרים עכשיו: ספיר" (2026-12-08): in a whole-institution stocktake the place being counted is shown
 * large, with "החלפת מקום" next to it – so nobody forgets to switch when moving to another department.
 * Without a place (or while switching) it is a select. Used on the stocktake page and in the scanner.
 */
export function CountPlace({
  places,
  value,
  onChange,
}: {
  places: ReadonlyArray<{ id: string; name: string }>;
  value: string;
  onChange: (id: string) => void;
}) {
  const [changing, setChanging] = useState(false);
  const current = places.find((p) => p.id === value);
  if (current && !changing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-teal-50 px-4 py-3 ring-2 ring-teal-600 ring-inset" data-count-current>
        <p className="flex items-center gap-2 text-2xl font-bold text-teal-950">
          <MapPin aria-hidden="true" className="size-6 shrink-0" />
          סופרים עכשיו: {current.name}
        </p>
        <button type="button" className={buttonClass('secondary')} onClick={() => setChanging(true)}>
          החלפת מקום
        </button>
      </div>
    );
  }
  return (
    <Field label="איפה סופרים עכשיו?" required>
      {(p) => (
        <select
          {...p}
          value={changing ? '' : value}
          onChange={(e) => {
            onChange(e.target.value);
            if (e.target.value) setChanging(false);
          }}
          className={inputClass}
          data-count-place
        >
          <option value="">בחירת מקום</option>
          {places.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
