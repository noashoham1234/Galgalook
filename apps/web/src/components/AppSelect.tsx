import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useState, type AriaAttributes } from 'react';
import { useIsPhone } from '../lib/device.ts';
import { Modal, ModalBody } from './Modal.tsx';
import { SearchField } from './SearchField.tsx';
import { inputClass } from './ui.ts';

/**
 * A choice field (after the "one door" review, 2026-12-09) – instead of the browser's own list, which
 * on a narrow screen opened outside the window:
 *   – computer: the usual select (stays inside the window there);
 *   – phone, up to 6 choices: big choice buttons right in place;
 *   – phone, more: a field that looks like today's and opens a sheet from the bottom with the list
 *     (grouped when the options have groups, a search when there are more than 10); one tap chooses
 *     and closes.
 * `segmented`: 2–3 choices on the page itself (e.g. the sort) – side-by-side buttons on every device.
 * The field keeps its `id`, so the form's `<label htmlFor>` still names it.
 */
export interface AppSelectOption {
  value: string;
  label: string;
  /** A heading for grouped lists ("מחלקות" / "מחסנים"). */
  group?: string;
}

const MAX_BUTTONS = 6;
const SEARCH_FROM = 10;

export function AppSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  emptyLabel,
  segmented = false,
  className = '',
  ...aria
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly AppSelectOption[];
  /** Shown while nothing is chosen (a required field) – not a choice itself. */
  placeholder?: string;
  /** A real choice for "" (e.g. "כל הדגמים", "לא נקבע"). */
  emptyLabel?: string;
  segmented?: boolean;
  className?: string;
  'aria-invalid'?: AriaAttributes['aria-invalid'];
  'aria-describedby'?: string;
  [data: `data-${string}`]: string | boolean | undefined;
}) {
  const phone = useIsPhone();
  const all: AppSelectOption[] = emptyLabel !== undefined ? [{ value: '', label: emptyLabel }, ...options] : [...options];
  const labelId = useLabelId(id);

  if (segmented || (phone && all.length <= MAX_BUTTONS)) {
    return (
      <div
        id={id}
        role="radiogroup"
        aria-labelledby={labelId}
        aria-invalid={aria['aria-invalid']}
        aria-describedby={aria['aria-describedby']}
        data-app-select="buttons"
        data-invalid={aria['aria-invalid'] ? 'true' : undefined}
        className={`grid gap-2 ${segmented ? 'grid-flow-col auto-cols-fr' : 'grid-cols-1'} ${className}`}
        {...dataOnly(aria)}
      >
        {all.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border-2 px-3 py-2 text-center font-medium ${
                on ? 'border-teal-700 bg-teal-50 text-teal-950' : 'border-navy-200 bg-white text-navy-900 hover:border-navy-300'
              }`}
            >
              {on ? <Check aria-hidden="true" className="size-4 shrink-0" /> : null}
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }

  if (phone) return <SheetSelect id={id} value={value} onChange={onChange} options={all} placeholder={placeholder} className={className} aria={aria} />;

  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} ${className}`} {...aria}>
      {emptyLabel === undefined && placeholder ? <option value="">{placeholder}</option> : null}
      {groupsOf(all).map(([group, items]) =>
        group ? (
          <optgroup key={group} label={group}>
            {items.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </optgroup>
        ) : (
          items.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))
        ),
      )}
    </select>
  );
}

function SheetSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  className,
  aria,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: AppSelectOption[];
  placeholder?: string;
  className: string;
  aria: Record<string, unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState<string | undefined>(undefined);
  const current = options.find((o) => o.value === value);
  const title = open ? (document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent?.replace('*', '').trim() ?? 'בחירה') : '';
  const shown = q ? options.filter((o) => o.label.includes(q)) : options;
  return (
    <>
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        data-app-select="sheet"
        className={`${inputClass} flex items-center justify-between gap-2 text-start ${className}`}
        {...aria}
      >
        <span className={current ? 'text-navy-950' : 'text-navy-600'}>{current?.label ?? placeholder ?? 'בחירה'}</span>
        <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-navy-500" />
      </button>
      {open ? (
        <Modal open onClose={() => setOpen(false)} title={title}>
          <ModalBody className="space-y-3 pb-3">
            {options.length > SEARCH_FROM ? <SearchField label="חיפוש" placeholder="חיפוש" value={q} onChange={setQ} /> : null}
            {groupsOf(shown).map(([group, items]) => (
              <section key={group ?? '-'} aria-label={group ?? title} className="space-y-1.5">
                {group ? <h3 className="text-sm font-semibold text-navy-700">{group}</h3> : null}
                <ul className="space-y-1.5">
                  {items.map((o) => {
                    const on = o.value === value;
                    return (
                      <li key={o.value}>
                        <button
                          type="button"
                          aria-pressed={on}
                          data-sheet-option={o.label}
                          onClick={() => {
                            onChange(o.value);
                            setOpen(false);
                          }}
                          className={`flex min-h-12 w-full items-center gap-2 rounded-lg border-2 px-3 text-start font-medium ${
                            on ? 'border-teal-700 bg-teal-50 text-teal-950' : 'border-navy-100 bg-white text-navy-900 hover:border-navy-300'
                          }`}
                        >
                          <span className="flex-1">{o.label}</span>
                          {on ? <Check aria-hidden="true" className="size-5 shrink-0" /> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </ModalBody>
        </Modal>
      ) : null}
    </>
  );
}

/** Options in order, grouped by their `group` (no group = one unnamed group). */
function groupsOf(options: readonly AppSelectOption[]): Array<[string | undefined, AppSelectOption[]]> {
  const out: Array<[string | undefined, AppSelectOption[]]> = [];
  for (const o of options) {
    const last = out.at(-1);
    if (last && last[0] === o.group) last[1].push(o);
    else out.push([o.group, [o]]);
  }
  return out;
}

function dataOnly(props: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(props).filter(([k]) => k.startsWith('data-')));
}

/** The id of the form's `<label for={id}>` (given one if it has none), so a button group is named by it. */
function useLabelId(id: string) {
  const fallback = useId();
  const [labelId, setLabelId] = useState<string | undefined>(undefined);
  useEffect(() => {
    const label = document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(id)}"]`);
    if (!label) return;
    if (!label.id) label.id = `${fallback}-label`;
    setLabelId(label.id);
  }, [id, fallback]);
  return labelId;
}
