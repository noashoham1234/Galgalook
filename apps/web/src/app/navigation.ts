import {
  Accessibility,
  ClipboardCheck,
  ClipboardPlus,
  LayoutDashboard,
  MapPin,
  Package,
  Printer,
  ScanLine,
  Settings,
  Truck,
  UserCog,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { Permission } from '@galgalook/shared';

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
 * "ראשי" (computer: לוח בקרה, מחלקות, כיסאות גלגלים; phone: מחלקות, סריקת ברקוד, כיסאות
 * גלגלים), "כלים", "ניהול". Items the user may not open, or that are not for this device,
 * are not shown; an empty group is not shown at all. Screens of later phases appear only
 * when built (ספירת מלאי והזמנות → "ניהול"). The account items (name, role, החלפת
 * סיסמה, יציאה) follow at the end of the menu (UserPanel).
 */
export const navGroups: NavGroup[] = [
  {
    label: 'ראשי',
    items: [
      { to: '/', label: 'לוח בקרה', icon: LayoutDashboard, desktopOnly: true },
      { to: '/locations', label: 'מחלקות', icon: MapPin },
      { to: '/scan', label: 'סריקת ברקוד', icon: ScanLine, phoneOnly: true },
      { to: '/wheelchairs', label: 'כיסאות גלגלים', icon: Accessibility },
    ],
  },
  {
    label: 'כלים',
    items: [
      { to: '/labels', label: 'הדפסת מדבקות', icon: Printer, permission: 'labels.print' },
      { to: '/requests', label: 'בקשות לכיסאות', icon: ClipboardPlus, permission: 'requests.manage' },
      { to: '/admin/accessories', label: 'ציוד נלווה', icon: Package },
    ],
  },
  {
    label: 'ניהול',
    items: [
      { to: '/maintenance', label: 'תחזוקה', icon: Wrench },
      { to: '/orders', label: 'ספירת מלאי והזמנות', icon: Truck, permission: 'orders.manage', desktopOnly: true },
      // 5d: counting works on phones (physiotherapists too); on a computer it is the tab "ספירות מלאי" of the screen above.
      { to: '/stocktake', label: 'ספירת מלאי', icon: ClipboardCheck, permission: 'stocktake.count', phoneOnly: true },
      { to: '/admin/institution', label: 'הגדרות מוסד', icon: Settings, permission: 'settings.edit', desktopOnly: true },
      { to: '/admin/users', label: 'ניהול משתמשים', icon: UserCog, permission: 'users.manage', desktopOnly: true },
    ],
  },
];

export const allNavItems: NavItem[] = navGroups.flatMap((g) => g.items);

/** The phone bottom bar after "תפריט" (which is the first, right-most button – 2026-12-02). */
export const mobilePrimaryPaths = ['/locations', '/scan', '/wheelchairs'];

/** The first screen on a phone (and where a phone goes from a computer-only screen). */
export const PHONE_HOME = '/locations';
