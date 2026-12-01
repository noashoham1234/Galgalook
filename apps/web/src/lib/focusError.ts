import { useEffect } from 'react';

/** Anything that marks a problem the user must fix: a field, a choice group, a picker or a form message. */
const ERROR_SELECTOR = '[aria-invalid="true"], [data-invalid="true"]';
const FOCUSABLE = 'input:not([type="hidden"]), select, textarea, button, [tabindex]';

/** The top-most open dialog, else the whole page (errors behind a dialog are not the user's focus). */
function currentRoot(): ParentNode {
  const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
  return dialogs.length ? dialogs[dialogs.length - 1]! : document;
}

/**
 * After a failed "המשך" / "שמירה": scroll the FIRST field with an error to the middle of
 * the screen (or of the dialog) and put the cursor in it. Runs after the error is drawn.
 */
export function focusFirstError(root?: ParentNode | null): void {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const marked = (root ?? currentRoot()).querySelector<HTMLElement>(ERROR_SELECTOR);
      if (!marked) return;
      const target = marked.matches(FOCUSABLE) ? marked : (marked.querySelector<HTMLElement>(FOCUSABLE) ?? marked);
      const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView?.({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
      target.focus({ preventScroll: true });
    }),
  );
}

/**
 * For react-hook-form forms (use with `shouldFocusError: false`): after each submit that
 * left an error on the screen – also an error the server sent back – go to the first one.
 * Keyed on the submit count only, so fixing one field never moves the cursor while typing.
 */
export function useFocusFirstError(submitCount: number): void {
  useEffect(() => {
    if (submitCount > 0) focusFirstError();
  }, [submitCount]);
}
