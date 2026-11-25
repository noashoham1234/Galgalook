import { PLACE_COLOR_PALETTE, placeTextColor, type PlaceColor } from '@galgalook/shared';
import { Check } from 'lucide-react';

/** A small dot in the place color, next to a department / storage room name (decorative). */
export function PlaceDot({ color, className = 'size-3' }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 rounded-full ring-1 ring-black/20 ${className}`}
      style={{ backgroundColor: color }}
      data-color={color}
    />
  );
}

/** Choosing a place color from the palette (radio buttons with the color names). */
export function PlaceColorPicker({
  kind,
  value,
  onChange,
}: {
  kind: PlaceColor['kind'];
  value: string;
  onChange: (hex: string) => void;
}) {
  const options = PLACE_COLOR_PALETTE.filter((c) => c.kind === kind);
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium text-navy-900">צבע</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {options.map((c) => {
          const selected = c.hex === value;
          return (
            <label
              key={c.hex}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 ring-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-teal-600 ${
                selected ? 'bg-teal-50 ring-2 ring-teal-600' : 'ring-navy-200 hover:bg-navy-50'
              }`}
            >
              <input type="radio" name="place-color" value={c.hex} checked={selected} onChange={() => onChange(c.hex)} className="sr-only" />
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-md ring-1 ring-black/20"
                style={{ backgroundColor: c.hex, color: placeTextColor(c.hex) }}
              >
                {selected ? <Check className="size-4" /> : null}
              </span>
              <span className="text-sm text-navy-900">{c.name}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
