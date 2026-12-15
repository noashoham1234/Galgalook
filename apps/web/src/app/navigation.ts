import {
  Accessibility,
  ClipboardCheck,
  ClipboardPlus,
  FileChartColumn,
  LayoutDashboard,
  MapPin,
  MessageSquareText,
  Package,
  PackagePlus,
  Printer,
  ScanLine,
  Settings,
  UserCog,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { Permission, UserRole } from '@galgalook/shared';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown only to users with this permission (server enforces it too). */
  permission?: Permission;
  /** A shorter name for the phone bottom bar. */
  shortLabel?: string;
  /** Only on computers (dashboard, printing, settings, user management); a phone opening it is sent to "מחלקות". */
  desktopOnly?: boolean;
  /** Only on phones ("סריקת ברקוד" – not on a computer at all, 2026-12-02). */
  phoneOnly?: boolean;
}

export interface NavGroup {
  /** A small title above the group ("ראשי" / "כלים" / "ניהול"). */
  label: string;
  items: NavItem[];
}

/**
 * The menu (user decision 2026-12-02, after the 4R-c review), with small group titles:
 * "ראשי" (computer: מחלקות, כיסאות גלגלים, לוח בקרה; phone: מחלקות, כיסאות גלגלים, סריקת
 * ברקוד – 2026-12-10), "כלים", "ניהול". Items the user may not open, or that are not for this device,
 * are not shown; an empty group is not shown at all. Screens of later phases appear only
 * when built. The account items (name, role, החלפת
 * סיסמה, יציאה) follow at the end of the menu (UserPanel).
 */
export const navGroups: NavGroup[] = [
  {
    label: 'ראשי',
    items: [
      // User, 2026-12-10 – computer: מחלקות · כיסאות גלגלים · לוח בקרה; phone: מחלקות · כיסאות גלגלים · סריקת ברקוד.
      { to: '/locations', label: 'מחלקות', icon: MapPin },
      { to: '/wheelchairs', label: 'כיסאות גלגלים', icon: Accessibility },
      { to: '/dashboard', label: 'לוח בקרה', icon: LayoutDashboard, desktopOnly: true },
      { to: '/scan', label: 'סריקת ברקוד', icon: ScanLine, phoneOnly: true },
    ],
  },
  {
    label: 'כלים',
    items: [
      { to: '/labels', label: 'הדפסת מדבקות', icon: Printer, permission: 'labels.print' },
      { to: '/requests', label: 'בקשות לכיסאות', icon: ClipboardPlus, permission: 'requests.manage' },
      // 2026-12-14: all three roles, computer and phone.
      { to: '/physio-requests', label: 'פניות לפיזיותרפיה', icon: MessageSquareText },
      { to: '/admin/accessories', label: 'ציוד נלווה', icon: Package },
    ],
  },
  {
    label: 'ניהול',
    items: [
      { to: '/maintenance', label: 'תחזוקה', icon: Wrench },
      // Phones and computers; physiotherapists count, the physio manager and management open / close.
      { to: '/stocktake', label: 'ספירת מלאי', icon: ClipboardCheck, permission: 'stocktake.count' },
      // Phase 6a: all three roles, computers only; in "ניהול" after "ספירת מלאי" (user, 2026-12-09).
      { to: '/reports', label: 'דוחות', icon: FileChartColumn, permission: 'reports.view', desktopOnly: true },
      { to: '/admin/institution', label: 'הגדרות מוסד', icon: Settings, permission: 'settings.edit', desktopOnly: true },
      { to: '/admin/users', label: 'ניהול משתמשים', icon: UserCog, permission: 'users.manage', desktopOnly: true },
    ],
  },
];

export const allNavItems: NavItem[] = navGroups.flatMap((g) => g.items);

const MANAGEMENT_MAIN = ['/dashboard', '/physio-requests', '/wheelchairs', '/locations'];

/**
 * Management (user, 2026-12-15): "ראשי" = לוח בקרה · פניות לפיזיותרפיה · כיסאות גלגלים · מחלקות – on the
 * phone too (the dashboard opens on a management phone); the other groups lose those items.
 */
export function navGroupsFor(role: UserRole | null): NavGroup[] {
  if (role !== 'management') return navGroups;
  const main = MANAGEMENT_MAIN.map((to) => {
    const item = allNavItems.find((i) => i.to === to)!;
    return to === '/dashboard' ? { ...item, desktopOnly: false } : item;
  });
  const rest = navGroups.slice(1).map((g) => ({ ...g, items: g.items.filter((i) => !MANAGEMENT_MAIN.includes(i.to)) }));
  // "הוספת כיסאות" in management's menu, first in "כלים" (2026-12-15; others reach it from the chair list).
  rest[0] = { ...rest[0]!, items: [{ to: '/wheelchairs/add', label: 'הוספת כיסאות', icon: PackagePlus, permission: 'chairs.add' }, ...rest[0]!.items] };
  return [{ label: 'ראשי', items: main }, ...rest];
}

/** The phone bottom bar after "תפריט" (which is the first, right-most button – 2026-12-02). */
export const mobilePrimaryPaths = ['/locations', '/scan', '/wheelchairs'];

/** The bottom bar of this role: management – three of its main screens (2026-12-15); "מחלקות" and the rest are in the menu. */
export function mobilePrimaryPathsFor(role: UserRole | null): string[] {
  return role === 'management' ? ['/dashboard', '/physio-requests', '/wheelchairs'] : mobilePrimaryPaths;
}

/** The first screen: management – the dashboard (every device, 2026-12-15); everyone else – "מחלקות". */
export function homePathFor(role: UserRole | null): string {
  return role === 'management' ? '/dashboard' : PHONE_HOME;
}

/** The first screen (computers and phones since 2026-12-10), and where a phone goes from a computer-only screen. */
export const PHONE_HOME = '/locations';
