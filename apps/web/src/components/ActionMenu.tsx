import { MoreVertical, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

export interface ActionMenuItem {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  /** When set, the item is shown greyed out with this reason. */
  disabledReason?: string;
  danger?: boolean;
}

/**
 * A "⋮" button that opens a short list of actions (disclosure pattern).
 * Escape / outside click closes it; focus returns to the button.
 */
export function ActionMenu({ label, items }: { label: string; items: ActionMenuItem[] }) {
  const [open, setOpen] = useState(false);
  /** Opens upward when there is not enough room below (last rows, phone bottom bar). */
  const [upward, setUpward] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          const rect = buttonRef.current?.getBoundingClientRect();
          setUpward(!!rect && window.innerHeight - rect.bottom < 320);
          setOpen((o) => !o);
        }}
        className="flex size-11 items-center justify-center rounded-lg text-navy-700 hover:bg-navy-50"
      >
        <MoreVertical aria-hidden="true" className="size-5" />
      </button>
      {open ? (
        <ul
          ref={listRef}
          id={id}
          className={`absolute end-0 z-50 w-72 rounded-xl border border-navy-100 bg-white p-2 shadow-lg ${upward ? 'bottom-full mb-1' : 'top-full mt-1'}`}
        >
          {items.map((item) => {
            const Icon = item.icon;
            const disabled = Boolean(item.disabledReason);
            return (
              <li key={item.label}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={`flex min-h-11 w-full items-start gap-3 rounded-lg px-3 py-2 text-start hover:bg-navy-50 disabled:cursor-not-allowed disabled:hover:bg-transparent ${
                    item.danger ? 'text-red-800' : 'text-navy-900'
                  } disabled:text-navy-400`}
                >
                  <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                  <span>
                    {item.label}
                    {item.disabledReason ? <span className="block text-xs text-navy-500">{item.disabledReason}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
