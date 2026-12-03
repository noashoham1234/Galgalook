import { MoreVertical, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

const MENU_WIDTH_REM = 18;
const GAP_PX = 4;

/**
 * Where the open list goes: fixed to the window, under the button (or above it when there
 * is not enough room below), its left edge on the button's left edge (RTL: the menu opens
 * toward the page), always inside the window. Fixed + a portal, so a card with
 * `overflow-hidden` never cuts it (after the 4R review, 2026-12-02).
 */
function menuPlace(button: HTMLElement): CSSProperties {
  const rect = button.getBoundingClientRect();
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const width = Math.min(MENU_WIDTH_REM * rem, window.innerWidth - 16);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  const upward = window.innerHeight - rect.bottom < 320 && rect.top > window.innerHeight - rect.bottom;
  return upward
    ? { position: 'fixed', left, width, bottom: window.innerHeight - rect.top + GAP_PX, maxHeight: rect.top - 16, overflowY: 'auto' }
    : { position: 'fixed', left, width, top: rect.bottom + GAP_PX, maxHeight: window.innerHeight - rect.bottom - 16, overflowY: 'auto' };
}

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
  const [place, setPlace] = useState<CSSProperties>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();

  // Follows the button while the page scrolls or the window changes size.
  useLayoutEffect(() => {
    if (!open) return;
    const follow = () => {
      if (buttonRef.current) setPlace(menuPlace(buttonRef.current));
    };
    follow();
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true });
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !listRef.current?.contains(target)) setOpen(false);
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
        onClick={() => setOpen((o) => !o)}
        className="flex size-11 items-center justify-center rounded-lg text-navy-700 hover:bg-navy-50"
      >
        <MoreVertical aria-hidden="true" className="size-5" />
      </button>
      {open ? createPortal(
        <ul
          ref={listRef}
          id={id}
          dir="rtl"
          style={place}
          data-action-menu
          className="z-50 rounded-xl border border-navy-100 bg-white p-2 text-start text-base font-normal shadow-lg"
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
        </ul>,
        document.body,
      ) : null}
    </div>
  );
}
