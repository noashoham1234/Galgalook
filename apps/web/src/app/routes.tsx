import { Navigate, type RouteObject } from 'react-router';
import { ChangePasswordPage } from '../auth/ChangePasswordPage.tsx';
import { ForgotPasswordPage } from '../auth/ForgotPasswordPage.tsx';
import { LoginPage } from '../auth/LoginPage.tsx';
import { RequireAuth } from '../auth/RequireAuth.tsx';
import { RequirePermission } from '../auth/permissions.tsx';
import { LoadingState } from '../components/States.tsx';
import { NotFoundPage } from '../pages/NotFoundPage.tsx';
import { AppShell } from './AppShell.tsx';
import { DesktopOnly } from './DesktopOnly.tsx';
import { HomeRedirect, ManagementOrDesktop } from './HomeRedirect.tsx';
import { PHONE_HOME } from './navigation.ts';

// Pages are loaded on demand (code splitting) so the first load on a phone stays small.
// The dashboard is for computers; a phone opening it goes to "מחלקות" (lib/device.ts) – except
// management, whose first screen it is on every device (2026-12-15).
const dashboard = () =>
  Promise.all([import('../pages/DashboardPage.tsx'), import('../pages/dashboard/ManagementDashboardPage.tsx')]).then(([m, management]) => ({
    Component: () => (
      <ManagementOrDesktop management={<management.ManagementDashboardPage />}>
        <m.DashboardPage />
      </ManagementOrDesktop>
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
const patientDetail = () => import('../pages/patients/PatientDetailPage.tsx').then((m) => ({ Component: m.PatientDetailPage }));
const maintenance = () =>
  import('../pages/repairs/MaintenancePage.tsx').then((m) => ({
    Component: () => (
      <RequirePermission permission="maintenance.view">
        <m.MaintenancePage />
      </RequirePermission>
    ),
  }));
// "בקשות לכיסאות": physio manager and management only (2026-12-02).
const requests = () =>
  import('../pages/requests/RequestsPage.tsx').then((m) => ({
    Component: () => (
      <RequirePermission permission="requests.manage">
        <m.RequestsPage />
      </RequirePermission>
    ),
  }));
// "פניות לפיזיותרפיה" (2026-12-14): every role, computer and phone (who sees what – in the server).
const physioRequests = () => import('../pages/physio-requests/PhysioRequestsPage.tsx').then((m) => ({ Component: m.PhysioRequestsPage }));
// "דוחות" (Phase 6a): computers only, all three roles.
const reports = () =>
  import('../pages/reports/ReportsPage.tsx').then((m) => ({
    Component: () => (
      <DesktopOnly fallback={PHONE_HOME}>
        <RequirePermission permission="reports.view">
          <m.ReportsPage />
        </RequirePermission>
      </DesktopOnly>
    ),
  }));
// "הצהרת נגישות" (6c): public – readable without logging in.
const accessibility = () => import('../pages/accessibility/AccessibilityStatementPage.tsx').then((m) => ({ Component: m.AccessibilityStatementPage }));
const place = () => import('../pages/locations/PlacePage.tsx').then((m) => ({ Component: m.PlacePage }));
const locations = () => import('../pages/locations/LocationsPage.tsx').then((m) => ({ Component: m.LocationsPage }));
const scan = () => import('../pages/scan/ScanPage.tsx').then((m) => ({ Component: m.ScanPage }));
const qrLink = () => import('../pages/scan/QrLinkPage.tsx').then((m) => ({ Component: m.QrLinkPage }));
// Printing labels works on phones too (4R-f, 2026-12-02).
const labels = () =>
  import('../pages/labels/LabelsPage.tsx').then((m) => ({
    Component: () => (
      <RequirePermission permission="labels.print">
        <m.LabelsPage />
      </RequirePermission>
    ),
  }));
const institution = () =>
  import('../pages/admin/InstitutionSettingsPage.tsx').then((m) => ({
    Component: () => (
      <DesktopOnly fallback={PHONE_HOME}>
        <RequirePermission permission="settings.edit">
          <m.InstitutionSettingsPage />
        </RequirePermission>
      </DesktopOnly>
    ),
  }));
// "הוספת כיסאות" (2026-12-07): by hand, from a scanned order document or from a CSV file – management too (2026-12-15).
const addChairs = () =>
  import('../pages/additions/AddChairsPage.tsx').then((m) => ({
    Component: () => (
      <RequirePermission permission="chairs.add">
        <m.AddChairsPage />
      </RequirePermission>
    ),
  }));
// "ספירת מלאי" (5d): phones and computers, everyone who counts (physiotherapists too).
const stocktakes = () =>
  import('../pages/stocktake/StocktakePage.tsx').then((m) => ({
    Component: () => (
      <RequirePermission permission="stocktake.count">
        <m.StocktakePage />
      </RequirePermission>
    ),
  }));
const stocktakeDetail = () =>
  import('../pages/stocktake/StocktakeDetailPage.tsx').then((m) => ({
    Component: () => (
      <RequirePermission permission="stocktake.count">
        <m.StocktakeDetailPage />
      </RequirePermission>
    ),
  }));
const accessories = () =>
  import('../pages/admin/AccessoriesPage.tsx').then((m) => ({
    Component: () => (
      <RequirePermission permission="accessories.view">
        <m.AccessoriesPage />
      </RequirePermission>
    ),
  }));
const users = () =>
  import('../pages/admin/UsersPage.tsx').then((m) => ({
    Component: () => (
      <DesktopOnly fallback={PHONE_HOME}>
        <RequirePermission permission="users.manage">
          <m.UsersPage />
        </RequirePermission>
      </DesktopOnly>
    ),
  }));

export const routes: RouteObject[] = [
  // Open without login.
  { path: '/login', element: <LoginPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/accessibility', lazy: accessibility, hydrateFallbackElement: <LoadingState /> },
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
      // The start screen is "מחלקות" on computers and phones (user, 2026-12-10); the dashboard has its own address.
      // Management starts on the dashboard (every device, 2026-12-15); everyone else on "מחלקות" (2026-12-10).
      { index: true, element: <HomeRedirect /> },
      { path: 'dashboard', lazy: dashboard },
      { path: 'wheelchairs', lazy: list },
      { path: 'wheelchairs/new', lazy: form },
      { path: 'wheelchairs/add', lazy: addChairs },
      { path: 'wheelchairs/:id', lazy: detail },
      { path: 'wheelchairs/:id/edit', lazy: form },
      { path: 'admin/users', lazy: users },
      // The assignment board moved into each department page (2026-12-01): old links go to the places.
      { path: 'assignments', element: <Navigate to="/locations" replace /> },
      { path: 'maintenance', lazy: maintenance },
      { path: 'requests', lazy: requests },
      { path: 'physio-requests', lazy: physioRequests },
      { path: 'reports', lazy: reports },
      // No separate patients screen (2026-12-02): patients are reached from "מחלקות".
      { path: 'patients', element: <Navigate to="/locations" replace /> },
      { path: 'patients/:id', lazy: patientDetail },
      { path: 'locations', lazy: locations },
      { path: 'locations/:kind/:id', lazy: place },
      { path: 'scan', lazy: scan },
      { path: 'labels', lazy: labels },
      { path: 'admin/institution', lazy: institution },
      { path: 'admin/accessories', lazy: accessories },
      // Orders were removed (2026-12-07 – the institution orders in its own system).
      { path: 'orders/*', element: <Navigate to="/stocktake" replace /> },
      { path: 'stocktake', lazy: stocktakes },
      { path: 'stocktake/:id', lazy: stocktakeDetail },
      // Target of QR label links: /c/<public token> (login first, then the chair page).
      { path: 'c/:token', lazy: qrLink },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
