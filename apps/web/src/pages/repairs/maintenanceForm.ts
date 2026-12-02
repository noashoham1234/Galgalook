/**
 * Opens the maintenance team's form in a new tab (4R-d). Kept in one place so a native
 * shell (Phase 7) can replace it, and so tests can see it was asked for.
 */
export function openMaintenanceForm(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}
