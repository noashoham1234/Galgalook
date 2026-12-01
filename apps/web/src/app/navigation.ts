import {
  Accessibility,
  BarChart3,
  ClipboardList,
  ClipboardPlus,
  LayoutDashboard,
  MapPin,
  Package,
  Printer,
  ScanLine,
  Settings,
  SquareKanban,
  Truck,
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
  /** Phase in which the screen becomes functional (1 = available now, no phase tag – also for screens finished in later phases). */
  phase: number;
  description: string;
  /** Shown only to users with this permission (server enforces it too). */
  permission?: Permission;
  /** Only on phones (lib/device.ts) – e.g. camera scanning. */
  phoneOnly?: boolean;
  /** Only on computers (dashboard, printing, reports, orders, settings, user management); a phone opening it is sent to the chair list. */
  desktopOnly?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    label: 'ראשי',
    items: [
      { to: '/', label: 'לוח בקרה', icon: LayoutDashboard, phase: 1, description: 'תמונת מצב של המלאי', desktopOnly: true },
      { to: '/wheelchairs', label: 'כיסאות גלגלים', icon: Accessibility, phase: 1, description: 'רשימת המלאי, חיפוש וסינון' },
      { to: '/scan', label: 'סריקת QR', icon: ScanLine, phase: 1, description: 'סריקת מדבקה על כיסא באמצעות מצלמת הטלפון', phoneOnly: true },
      { to: '/assignments', label: 'לוח שיוכים', icon: SquareKanban, phase: 1, description: 'שיוך כיסאות למטופלים, החזרה והחלפה' },
    ],
  },
  {
    label: 'ניהול שוטף',
    items: [
      { to: '/patients', label: 'מטופלים', icon: Users, phase: 1, description: 'רשומות מטופלים מינימליות: שם ומחלקה' },
      { to: '/locations', label: 'מחלקות ומיקומים', icon: MapPin, phase: 1, description: '10 המחלקות ו-3 המחסנים' },
      { to: '/maintenance', label: 'תחזוקה', icon: Wrench, phase: 1, description: 'הכיסאות שבתיקון עכשיו' },
      { to: '/requests', label: 'בקשות לכיסאות', icon: ClipboardPlus, phase: 1, description: 'רשימת ההמתנה לכיסאות: בקשות לפי דגם ומידה' },
      { to: '/orders', label: 'הזמנות וקליטה', icon: Truck, phase: 5, description: 'הזמנות רכש וקליטת כיסאות חדשים', desktopOnly: true },
      { to: '/labels', label: 'הדפסת מדבקות', icon: Printer, phase: 1, description: 'מדבקות QR לכיסאות ומדבקות שם למטופלים', permission: 'labels.print', desktopOnly: true },
    ],
  },
  {
    label: 'דוחות ומערכת',
    items: [
      { to: '/reports', label: 'דוחות', icon: BarChart3, phase: 6, description: 'דוחות לפי מחלקה, דגם, מידה, גיל ותחזוקה', permission: 'reports.view', desktopOnly: true },
      { to: '/stocktake', label: 'ספירת מלאי', icon: ClipboardList, phase: 6, description: 'ספירה וסריקה של כיסאות במחלקה או במחסן' },
      { to: '/admin/accessories', label: 'ציוד נלווה', icon: Package, phase: 1, description: 'רשימת הציוד שאפשר לבחור לכיסא' },
      { to: '/admin/institution', label: 'הגדרות מוסד', icon: Settings, phase: 1, description: 'שם המוסד, לוגו ועיצוב מדבקת השם', permission: 'settings.edit', desktopOnly: true },
      { to: '/admin/users', label: 'ניהול משתמשים', icon: UserCog, phase: 1, description: 'משתמשים, תפקידים, סיסמאות ויומן שינויים', permission: 'users.manage', desktopOnly: true },
    ],
  },
];

export const allNavItems: NavItem[] = navGroups.flatMap((g) => g.items);

/** The four most-used destinations shown in the mobile bottom bar. */
export const mobilePrimaryPaths = ['/wheelchairs', '/scan', '/patients', '/assignments'];
