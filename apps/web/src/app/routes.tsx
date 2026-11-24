import type { RouteObject } from 'react-router';
import { ChangePasswordPage } from '../auth/ChangePasswordPage.tsx';
import { LoginPage } from '../auth/LoginPage.tsx';
import { RequireAuth } from '../auth/RequireAuth.tsx';
import { LoadingState } from '../components/States.tsx';
import { ComingSoonPage } from '../pages/ComingSoonPage.tsx';
import { NotFoundPage } from '../pages/NotFoundPage.tsx';
import { AppShell } from './AppShell.tsx';
import { allNavItems } from './navigation.ts';

// Pages are loaded on demand (code splitting) so the first load on a phone stays small.
const dashboard = () => import('../pages/DashboardPage.tsx').then((m) => ({ Component: m.DashboardPage }));
const list = () => import('../pages/wheelchairs/WheelchairListPage.tsx').then((m) => ({ Component: m.WheelchairListPage }));
const detail = () => import('../pages/wheelchairs/WheelchairDetailPage.tsx').then((m) => ({ Component: m.WheelchairDetailPage }));
const form = () => import('../pages/wheelchairs/WheelchairFormPage.tsx').then((m) => ({ Component: m.WheelchairFormPage }));

const plannedPages: RouteObject[] = allNavItems
  .filter((item) => item.phase > 1)
  .map((item) => ({ path: item.to.slice(1), element: <ComingSoonPage path={item.to} /> }));

export const routes: RouteObject[] = [
  // Open without login.
  { path: '/login', element: <LoginPage /> },
  // Needs a login, but not the full app (also used for a forced password change).
  { path: '/change-password', element: <ChangePasswordPage /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    hydrateFallbackElement: <LoadingState />,
    children: [
      { index: true, lazy: dashboard },
      { path: 'wheelchairs', lazy: list },
      { path: 'wheelchairs/new', lazy: form },
      { path: 'wheelchairs/:id', lazy: detail },
      { path: 'wheelchairs/:id/edit', lazy: form },
      // Target of QR deep links in Phase 3: /c/<public-token>
      {
        path: 'c/:token',
        element: <ComingSoonPage title="פתיחת כיסא מסריקה" phase={3} description="קישור מסריקת מדבקת QR" />,
      },
      ...plannedPages,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
