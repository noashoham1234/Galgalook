import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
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
  return render(<RouterProvider router={router} />);
}

describe('AppShell', () => {
  it('shows the Hebrew app name and the demo-data badge', () => {
    renderShell();
    expect(screen.getAllByText('גלגלוק').length).toBeGreaterThan(0);
    expect(screen.getByText('נתוני הדגמה')).toBeInTheDocument();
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

  it('provides a skip link to the main content', () => {
    renderShell();
    expect(screen.getByRole('link', { name: 'דילוג לתוכן הראשי' })).toHaveAttribute('href', '#main');
  });
});
