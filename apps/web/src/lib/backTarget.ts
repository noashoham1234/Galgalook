/** The start screen (2026-12-10: "מחלקות" on computers and phones): no "חזרה" there. */
export const HOME_PATH = '/locations';

/**
 * The logical parent of a page – where "חזרה" goes when nothing was open before it in the app
 * (opened from a link or a scan). A patient page sets its own department (useBackParent).
 */
export function parentPath(pathname: string): string | null {
  if (pathname === '/' || pathname === HOME_PATH) return null;
  const edit = /^\/wheelchairs\/([^/]+)\/edit$/.exec(pathname);
  if (edit) return `/wheelchairs/${edit[1]}`;
  if (/^\/wheelchairs\/.+/.test(pathname) || pathname.startsWith('/c/')) return '/wheelchairs';
  if (/^\/stocktake\/.+/.test(pathname)) return '/stocktake';
  return HOME_PATH;
}
