import { useRef, useState, type PointerEvent } from 'react';

/** How far (px) a row must be pulled sideways to count as a swipe. */
export const SWIPE_DISTANCE = 80;
const MAX_PULL = 140;
/**
 * How far the row itself moves (after the 4R review: the card stays readable). The pointer still has
 * to travel SWIPE_DISTANCE; the row follows at a slower pace, up to this.
 */
export const SWIPE_SHOW = 76;
/** Interactive parts of a row never start a swipe (links, buttons, fields, draggable chairs). */
const NO_SWIPE = 'a, button, input, select, textarea, label, [data-chair-chip], [data-no-swipe]';

export type SwipeDirection = 'right' | 'left';

/**
 * Swipe a row sideways (2026-12-08: right = "שיוך / החלפת כיסא", left = "מדבקת שם" on a patient row).
 * Works with a finger and with a mouse. A mostly vertical move is left to the page (scrolling). The row
 * follows the pointer; letting go after SWIPE_DISTANCE calls that side's action. A side without an
 * action does not move. The row's ⋮ menu stays the accessible alternative (keyboard, screen readers).
 */
export function useSwipe(actions: { right?: () => void; left?: () => void }) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const decided = useRef<'swipe' | 'scroll' | null>(null);
  const [dx, setDx] = useState(0);
  const enabled = Boolean(actions.right || actions.left);

  const reset = () => {
    start.current = null;
    decided.current = null;
    setDx(0);
  };
  const clamp = (moveX: number) => {
    const min = actions.left ? -MAX_PULL : 0;
    const max = actions.right ? MAX_PULL : 0;
    return Math.min(max, Math.max(min, moveX));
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
            const sideways = Math.abs(moveX) > Math.abs(moveY) && clamp(moveX) !== 0;
            decided.current = sideways ? 'swipe' : 'scroll';
            if (decided.current === 'swipe') e.currentTarget.setPointerCapture(e.pointerId);
          }
          if (decided.current === 'swipe') setDx(clamp(moveX));
        },
        onPointerUp: () => {
          const action = decided.current === 'swipe' ? (dx >= SWIPE_DISTANCE ? actions.right : dx <= -SWIPE_DISTANCE ? actions.left : undefined) : undefined;
          reset();
          action?.();
        },
        onPointerCancel: reset,
        // The browser took the pointer away (e.g. it started scrolling): never leave the row half-moved.
        onLostPointerCapture: () => {
          if (start.current) reset();
        },
      }
    : {};

  const shown = Math.sign(dx) * Math.min(SWIPE_SHOW, Math.abs(dx) * 0.6);
  return {
    handlers,
    /** Which side is being pulled now (null = none). */
    direction: (dx > 0 ? 'right' : dx < 0 ? 'left' : null) as SwipeDirection | null,
    /** 0 … 1: how far towards a swipe (for the hint behind the row). */
    progress: Math.min(1, Math.abs(dx) / SWIPE_DISTANCE),
    style: dx ? { transform: `translateX(${shown}px)` } : undefined,
    swiping: dx !== 0,
  };
}
