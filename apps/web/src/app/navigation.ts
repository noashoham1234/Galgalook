import {
  Accessibility,
  ClipboardPlus,
  LayoutDashboard,
  MapPin,
  Package,
  Printer,
  ScanLine,
  Settings,
  UserCog,
  Users,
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
}

export interface NavGroup {
  /** For screen readers only – the menu has no visible group titles (2026-12-02). */
  label: string;
  items: NavItem[];
}

/**
 * The menu (2026-12-02, same order on phones and computers): the work screens,
 * then – after a line – the manager / management screens. Screens of later
 * phases are not shown until they are built (ספירת מלאי והזמנות comes after
 * "ניהול משתמשים"). The account items (name, role, החלפת סיסמה, יציאה) follow at
 * the end of the menu (UserPanel).
 */
export const navGroups: NavGroup[] = [
  {
    label: 'מסכי עבודה',
    items: [
      { to: '/', label: 'לוח בקרה', icon: LayoutDashboard, desktopOnly: true },
      { to: '/locations', label: 'מחלקות', icon: MapPin },
      { to: '/scan', label: 'סריקת ברקוד', icon: ScanLine },
      { to: '/labels', label: 'הדפסת מדבקות', icon: Printer, permission: 'labels.print', desktopOnly: true },
      { to: '/wheelchairs', label: 'כיסאות גלגלים', icon: Accessibility },
      { to: '/patients', label: 'מטופלים', icon: Users },
      { to: '/maintenance', label: 'תחזוקה', icon: Wrench },
      { to: '/requests', label: 'בקשות לכיסאות', icon: ClipboardPlus, permission: 'requests.manage' },
      { to: '/admin/accessories', label: 'ציוד נלווה', icon: Package },
    ],
  },
  {
    label: 'ניהול',
    items: [
      { to: '/admin/users', label: 'ניהול משתמשים', icon: UserCog, permission: 'users.manage', desktopOnly: true },
      { to: '/admin/institution', label: 'הגדרות מוסד', icon: Settings, permission: 'settings.edit', desktopOnly: true },
    ],
  },
];

export const allNavItems: NavItem[] = navGroups.flatMap((g) => g.items);

/** The phone bottom bar, right to left; "תפריט" follows as the last (left-most) button. */
export const mobilePrimaryPaths = ['/locations', '/scan', '/wheelchairs'];

/** The first screen on a phone (and where a phone goes from a computer-only screen). */
export const PHONE_HOME = '/locations';
