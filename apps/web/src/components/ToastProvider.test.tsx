import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ToastProvider } from './ToastProvider.tsx';
import { useToast, type ToastApi } from './toast-context.ts';

let api: ToastApi;
function Grab() {
  api = useToast();
  return null;
}

function setUp() {
  render(
    <ToastProvider>
      <Grab />
    </ToastProvider>,
  );
  return () => within(screen.getByTestId('toasts')).queryAllByText(/./, { selector: 'p' }).map((p) => p.textContent);
}

describe('messages (user, 2026-12-10)', () => {
  it('shows one message at a time: a new one replaces the previous at once', () => {
    const shown = setUp();
    act(() => api.show('ראשונה'));
    act(() => api.show('שנייה', 'info'));
    expect(shown()).toEqual(['שנייה']);
  });

  it('an error is never replaced by an ordinary message; a new error replaces it', () => {
    const shown = setUp();
    act(() => api.show('שגיאה', 'error'));
    act(() => api.show('נשמר.'));
    expect(shown()).toEqual(['שגיאה', 'נשמר.']);
    act(() => api.show('עוד הודעה'));
    expect(shown()).toEqual(['שגיאה', 'עוד הודעה']);
    act(() => api.show('שגיאה אחרת', 'error'));
    expect(shown()).toEqual(['שגיאה אחרת']);
  });

  it('the close button comes first – the top right corner in RTL', () => {
    setUp();
    act(() => api.show('נשמר.'));
    const toast = screen.getByTestId('toasts').querySelector('[data-toast]')!;
    expect(toast.firstElementChild).toHaveAttribute('aria-label', 'סגירת הודעה');
  });
});
