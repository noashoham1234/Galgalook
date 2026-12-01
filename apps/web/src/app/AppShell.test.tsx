import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthStateForTests } from '../auth/session.ts';
import { ToastProvider } from '../components/ToastProvider.tsx';
import { AppShell } from './AppShell.tsx';

function renderShell(path = '/') {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { index: true, element: <h1>דף הבית</h1> },
          { path: 'wheelchairs', element: <h1>כיסאות</h1> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const manager = { id: 'u1', fullName: 'דנה הדגמה', role: 'physio_manager', mustChangePassword: false, departmentIds: [] } as const;

// The server settings (GET /auth/settings): demo mode on.
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ sessionHours: 12, rememberMeDays: 14, demoMode: true }), { status: 200 })),
  );
});

describe('AppShell', () => {
  afterEach(() => setAuthStateForTests({ status: 'loading' }));

  it('shows the logged-in user with role, and account actions', () => {
    setAuthStateForTests({ status: 'authenticated', user: manager });
    renderShell();
    expect(screen.getAllByText('דנה הדגמה').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/מנהל\/ת פיזיותרפיה/).length).toBeGreaterThan(0);
    const account = screen.getByRole('region', { name: 'החשבון שלי' });
    expect(within(account).getByRole('link', { name: 'החלפת סיסמה' })).toHaveAttribute('href', '/change-password');
    expect(within(account).getByRole('button', { name: 'יציאה' })).toBeInTheDocument();
  });

  it('shows the Hebrew app name and, in demo mode, the demo-data badge', async () => {
    renderShell();
    expect(screen.getAllByText('גלגלוק').length).toBeGreaterThan(0);
    expect(await screen.findByText('נתוני הדגמה')).toBeInTheDocument();
  });

  it('top-bar user menu: opens with change password and logout, closes with Escape', async () => {
    const user = userEvent.setup();
    setAuthStateForTests({ status: 'authenticated', user: manager });
    renderShell();
    const button = screen.getByRole('button', { name: /דנה הדגמה.*תפריט החשבון/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const menu = document.getElementById(button.getAttribute('aria-controls')!)!;
    expect(within(menu).getByRole('link', { name: 'החלפת סיסמה' })).toHaveFocus();
    expect(within(menu).getByRole('button', { name: 'יציאה' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('shows menu items by role: physiotherapists see no reports or user management', () => {
    setAuthStateForTests({ status: 'authenticated', user: { ...manager, role: 'physiotherapist' } });
    const { unmount } = renderShell();
    let nav = screen.getByRole('navigation', { name: 'ניווט ראשי' });
    expect(within(nav).queryByRole('link', { name: /דוחות/ })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: /ניהול משתמשים/ })).not.toBeInTheDocument();
    unmount();

    for (const role of ['physio_manager', 'management'] as const) {
      setAuthStateForTests({ status: 'authenticated', user: { ...manager, role } });
      const view = renderShell();
      nav = screen.getByRole('navigation', { name: 'ניווט ראשי' });
      expect(within(nav).getByRole('link', { name: /דוחות/ })).toBeInTheDocument();
      expect(within(nav).getByRole('link', { name: /ניהול משתמשים/ })).toHaveAttribute('href', '/admin/users');
      view.unmount();
    }
  });

  it('renders the main navigation with Hebrew labels and marks the current page', () => {
    renderShell('/wheelchairs');
    const nav = screen.getByRole('navigation', { name: 'ניווט ראשי' });
    const link = within(nav).getByRole('link', { name: /כיסאות גלגלים/ });
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: /לוח בקרה/ })).not.toHaveAttribute('aria-current');
  });

  it('opens and closes the mobile "more" menu with the keyboard', async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole('button', { name: 'עוד' }));
    expect(screen.getByRole('dialog', { name: 'תפריט' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'תפריט' })).not.toBeInTheDocument();
  });

  it('on phones, the logo and app name in the top bar open the full menu', async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole('button', { name: /גלגלוק – פתיחת התפריט/ }));
    const dialog = screen.getByRole('dialog', { name: 'תפריט' });
    expect(within(dialog).getByRole('navigation', { name: 'ניווט ראשי' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'תפריט' })).not.toBeInTheDocument();
  });

  it('provides a skip link to the main content', () => {
    renderShell();
    expect(screen.getByRole('link', { name: 'דילוג לתוכן הראשי' })).toHaveAttribute('href', '#main');
  });
});
