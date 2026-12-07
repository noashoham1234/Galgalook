import { useRef, useState, type PointerEvent } from 'react';

/** How far (px) a row must be pulled to the right to count as a swipe. */
export const SWIPE_DISTANCE = 80;
const MAX_PULL = 140;
/**
 * How far the row itself moves (after the 4R review: the card stays readable). The pointer
 * still has to travel SWIPE_DISTANCE; the row follows at a slower pace, up to this.
 */
export const SWIPE_SHOW = 76;
/** Interactive parts of a row never start a swipe (links, buttons, fields, draggable chairs). */
const NO_SWIPE = 'a, button, input, select, textarea, label, [data-chair-chip], [data-no-swipe]';

/**
 * Swipe right on a row (2026-12-02: a patient row opens "שיוך כיסא"). Works with a finger
 * and with a mouse. A mostly vertical move is left to the page (scrolling). The row
 * follows the pointer; letting go after SWIPE_DISTANCE calls `onSwipe`. The ⋮ menu of
 * the row stays the accessible alternative (keyboard, screen readers).
 */
export function useSwipeRight(onSwipe: () => void, enabled: boolean) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const decided = useRef<'swipe' | 'scroll' | null>(null);
  const [dx, setDx] = useState(0);

  const reset = () => {
    start.current = null;
    decided.current = null;
    setDx(0);
  };

  const handlers = enabled
    ? {
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest(NO_SWIPE)) return;
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          decided.current = null;
        },
        onPointerMove: (e: PointerEvent<HTMLElement>) => {
          const s = start.current;
          if (!s || s.id !== e.pointerId) return;
          const moveX = e.clientX - s.x;
          const moveY = e.clientY - s.y;
          if (!decided.current) {
            if (Math.abs(moveX) < 8 && Math.abs(moveY) < 8) return;
            decided.current = Math.abs(moveX) > Math.abs(moveY) && moveX > 0 ? 'swipe' : 'scroll';
            if (decided.current === 'swipe') e.currentTarget.setPointerCapture(e.pointerId);
          }
          if (decided.current === 'swipe') setDx(Math.min(MAX_PULL, Math.max(0, moveX)));
        },
        onPointerUp: () => {
          const done = decided.current === 'swipe' && dx >= SWIPE_DISTANCE;
          reset();
          if (done) onSwipe();
        },
        onPointerCancel: reset,
        // The browser took the pointer away (e.g. it started scrolling): never leave the row half-moved.
        onLostPointerCapture: () => {
          if (start.current) reset();
        },
      }
    : {};

  return {
    handlers,
    /** 0 … 1: how far towards a swipe (for the hint behind the row). */
    progress: Math.min(1, dx / SWIPE_DISTANCE),
    style: dx ? { transform: `translateX(${Math.min(SWIPE_SHOW, dx * 0.6)}px)` } : undefined,
    swiping: dx > 0,
  };
}
