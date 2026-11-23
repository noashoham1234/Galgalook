import type { RouteObject } from 'react-router';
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
  {
    path: '/',
    element: <AppShell />,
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
      {
        path: 'login',
        element: <ComingSoonPage title="התחברות" phase={2} description="כניסה למערכת עם שם משתמש וסיסמה" />,
      },
      ...plannedPages,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
