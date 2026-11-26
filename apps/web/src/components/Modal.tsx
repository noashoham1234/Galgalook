import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { buttonClass, type ButtonVariant } from './ui.ts';

/** Open dialogs, newest last: only the top one handles Escape and Tab (a dialog may open another one). */
const openStack: object[] = [];

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Accessible modal: traps Tab focus, closes on Escape, restores focus on close.
 * `placement="side"` renders a drawer from the start (right) edge for mobile menus.
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  role = 'dialog',
  placement = 'center',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  role?: 'dialog' | 'alertdialog';
  placement?: 'center' | 'side';
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // The latest onClose, so a parent re-render (new function) does not re-run the focus effect.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const token = {};
    openStack.push(token);
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (openStack[openStack.length - 1] !== token) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusables.length === 0) return;
      const firstEl = focusables[0]!;
      const lastEl = focusables[focusables.length - 1]!;
      if (event.shiftKey && document.activeElement === firstEl) {
        event.preventDefault();
        lastEl.focus();
      } else if (!event.shiftKey && document.activeElement === lastEl) {
        event.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      openStack.splice(openStack.indexOf(token), 1);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = overflow;
      previouslyFocused?.focus();
    };
  }, [open]);

  if (!open) return null;

  const panelClass =
    placement === 'side'
      ? // The side menu: from the right (RTL start), navy for its full height, scrolls inside.
        'fixed inset-y-0 start-0 flex w-80 max-w-[85vw] flex-col overflow-y-auto overscroll-contain bg-navy-900 shadow-xl'
      : // Never taller than the screen: long forms scroll inside the window (phones).
        'relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-xl bg-white p-6 shadow-xl';

  return createPortal(
    <div className={`fixed inset-0 z-50 ${placement === 'center' ? 'flex items-center justify-center p-4' : ''}`}>
      <div aria-hidden="true" className="fixed inset-0 bg-navy-950/50" onClick={onClose} />
      <div ref={panelRef} role={role} aria-modal="true" aria-labelledby={titleId} className={panelClass}>
        <h2 id={titleId} className={placement === 'side' ? 'sr-only' : 'mb-2 text-xl font-bold text-navy-950'}>
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'ביטול',
  confirmVariant = 'primary',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  confirmVariant?: ButtonVariant;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} role="alertdialog">
      <div className="text-navy-700">{message}</div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button type="button" data-autofocus className={buttonClass('secondary')} onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="button" className={buttonClass(confirmVariant)} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
