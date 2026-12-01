import { Navigate, type RouteObject } from 'react-router';
import { ChangePasswordPage } from '../auth/ChangePasswordPage.tsx';
import { ForgotPasswordPage } from '../auth/ForgotPasswordPage.tsx';
import { LoginPage } from '../auth/LoginPage.tsx';
import { RequireAuth } from '../auth/RequireAuth.tsx';
import { RequirePermission } from '../auth/permissions.tsx';
import { LoadingState } from '../components/States.tsx';
import { ComingSoonPage } from '../pages/ComingSoonPage.tsx';
import { NotFoundPage } from '../pages/NotFoundPage.tsx';
import { AppShell } from './AppShell.tsx';
import { DesktopOnly } from './DesktopOnly.tsx';
import { allNavItems } from './navigation.ts';

// Pages are loaded on demand (code splitting) so the first load on a phone stays small.
// The dashboard is for computers; a phone opening it goes to the chair list (lib/device.ts).
const dashboard = () =>
  import('../pages/DashboardPage.tsx').then((m) => ({
    Component: () => (
      <DesktopOnly fallback="/wheelchairs" quiet>
        <m.DashboardPage />
      </DesktopOnly>
    ),
  }));
const list = () => import('../pages/wheelchairs/WheelchairListPage.tsx').then((m) => ({ Component: m.WheelchairListPage }));
const detail = () => import('../pages/wheelchairs/WheelchairDetailPage.tsx').then((m) => ({ Component: m.WheelchairDetailPage }));
// Pages that need a permission are wrapped, so a direct link shows "אין הרשאה" (the server refuses anyway).
const form = () =>
  import('../pages/wheelchairs/WheelchairFormPage.tsx').then((m) => ({
    Component: () => (
      <RequirePermission permission="chairs.edit">
        <m.WheelchairFormPage />
      </RequirePermission>
    ),
  }));
const patients = () => import('../pages/patients/PatientsPage.tsx').then((m) => ({ Component: m.PatientsPage }));
const patientDetail = () => import('../pages/patients/PatientDetailPage.tsx').then((m) => ({ Component: m.PatientDetailPage }));
const maintenance = () => import('../pages/repairs/MaintenancePage.tsx').then((m) => ({ Component: m.MaintenancePage }));
const requests = () => import('../pages/requests/RequestsPage.tsx').then((m) => ({ Component: m.RequestsPage }));
const place = () => import('../pages/locations/PlacePage.tsx').then((m) => ({ Component: m.PlacePage }));
const locations = () => import('../pages/locations/LocationsPage.tsx').then((m) => ({ Component: m.LocationsPage }));
const scan = () => import('../pages/scan/ScanPage.tsx').then((m) => ({ Component: m.ScanPage }));
const qrLink = () => import('../pages/scan/QrLinkPage.tsx').then((m) => ({ Component: m.QrLinkPage }));
const labels = () =>
  import('../pages/labels/LabelsPage.tsx').then((m) => ({
    Component: () => (
      <DesktopOnly fallback="/wheelchairs">
        <RequirePermission permission="labels.print">
          <m.LabelsPage />
        </RequirePermission>
      </DesktopOnly>
    ),
  }));
const institution = () =>
  import('../pages/admin/InstitutionSettingsPage.tsx').then((m) => ({
    Component: () => (
      <DesktopOnly fallback="/wheelchairs">
        <RequirePermission permission="settings.edit">
          <m.InstitutionSettingsPage />
        </RequirePermission>
      </DesktopOnly>
    ),
  }));
const accessories = () => import('../pages/admin/AccessoriesPage.tsx').then((m) => ({ Component: m.AccessoriesPage }));
const users = () =>
  import('../pages/admin/UsersPage.tsx').then((m) => ({
    Component: () => (
      <DesktopOnly fallback="/wheelchairs">
        <RequirePermission permission="users.manage">
          <m.UsersPage />
        </RequirePermission>
      </DesktopOnly>
    ),
  }));

const plannedPages: RouteObject[] = allNavItems
  .filter((item) => item.phase > 1)
  .map((item) => ({
    path: item.to.slice(1),
    element: item.desktopOnly ? (
      <DesktopOnly fallback="/wheelchairs">
        <ComingSoonPage path={item.to} />
      </DesktopOnly>
    ) : (
      <ComingSoonPage path={item.to} />
    ),
  }));

export const routes: RouteObject[] = [
  // Open without login.
  { path: '/login', element: <LoginPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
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
      { path: 'admin/users', lazy: users },
      // The assignment board moved into each department page (2026-12-01): old links go to the places.
      { path: 'assignments', element: <Navigate to="/locations" replace /> },
      { path: 'maintenance', lazy: maintenance },
      { path: 'requests', lazy: requests },
      { path: 'patients', lazy: patients },
      { path: 'patients/:id', lazy: patientDetail },
      { path: 'locations', lazy: locations },
      { path: 'locations/:kind/:id', lazy: place },
      { path: 'scan', lazy: scan },
      { path: 'labels', lazy: labels },
      { path: 'admin/institution', lazy: institution },
      { path: 'admin/accessories', lazy: accessories },
      // Target of QR label links: /c/<public token> (login first, then the chair page).
      { path: 'c/:token', lazy: qrLink },
      ...plannedPages,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
