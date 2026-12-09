import { useRef, type MouseEvent, type PointerEvent } from 'react';

/** How long (ms) a finger must stay down for a long press. */
export const LONG_PRESS_MS = 500;
const MOVE_LIMIT = 10;

/**
 * A long press (2026-12-09: "selection for printing" starts with a long press on a card / row).
 * Moving more than a few pixels (scrolling, swiping) cancels it. After a long press the click that
 * follows is swallowed (so a link is not opened and a card is not toggled twice), and the phone's
 * own long-press menu (copy link, …) is not shown. `enabled = false` = plain element.
 */
export function useLongPress(onLongPress: () => void, enabled = true) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };

  // Always swallow the click right after a long press – also once the long press has switched itself
  // off (it starts "מצב בחירה", which disables it): otherwise that click would undo the choice.
  const after = {
    // A touch screen may send no click after a long press: a new press always counts again.
    onPointerDown: () => {
      fired.current = false;
    },
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onContextMenu: (e: MouseEvent<HTMLElement>) => {
      // A touch long press opens the browser's menu on links: never while selecting by long press.
      if (fired.current || timer.current) e.preventDefault();
    },
  };
  if (!enabled) return after;
  return {
    ...after,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        fired.current = true;
        timer.current = null;
        navigator.vibrate?.(30);
        onLongPress();
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > MOVE_LIMIT) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
  };
}
