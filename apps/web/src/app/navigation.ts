import {
  Accessibility,
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  MapPin,
  Printer,
  ScanLine,
  Settings,
  SquareKanban,
  Truck,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Phase in which the screen becomes functional (1 = available now). */
  phase: number;
  description: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    label: 'ראשי',
    items: [
      { to: '/', label: 'לוח בקרה', icon: LayoutDashboard, phase: 1, description: 'תמונת מצב של המלאי' },
      { to: '/wheelchairs', label: 'כיסאות גלגלים', icon: Accessibility, phase: 1, description: 'רשימת המלאי, חיפוש וסינון' },
      { to: '/scan', label: 'סריקת QR', icon: ScanLine, phase: 3, description: 'סריקת מדבקה על כיסא באמצעות מצלמת הטלפון' },
      { to: '/assignments', label: 'לוח שיוכים', icon: SquareKanban, phase: 4, description: 'שיוך כיסאות למטופלים, החזרה והחלפה' },
    ],
  },
  {
    label: 'ניהול שוטף',
    items: [
      { to: '/patients', label: 'מטופלים', icon: Users, phase: 2, description: 'רשומות מטופלים מינימליות ופרופיל דרישות' },
      { to: '/locations', label: 'מחלקות ומיקומים', icon: MapPin, phase: 2, description: 'מחלקות, מחסנים וחדרי תחזוקה' },
      { to: '/maintenance', label: 'תחזוקה', icon: Wrench, phase: 4, description: 'דיווח תקלות, בדיקות ותיקונים' },
      { to: '/orders', label: 'הזמנות וקליטה', icon: Truck, phase: 5, description: 'הזמנות רכש, קליטת כיסאות ובקשות שלא נענו' },
      { to: '/labels', label: 'הדפסת מדבקות', icon: Printer, phase: 3, description: 'הדפסת מדבקות QR בגיליון A4' },
    ],
  },
  {
    label: 'דוחות ומערכת',
    items: [
      { to: '/reports', label: 'דוחות', icon: BarChart3, phase: 6, description: 'דוחות לפי מחלקה, קטגוריה, גיל ותחזוקה' },
      { to: '/stocktake', label: 'ספירת מלאי', icon: ClipboardList, phase: 6, description: 'ספירה וסריקה של כיסאות במחלקה או במחסן' },
      { to: '/admin', label: 'ניהול מערכת', icon: Settings, phase: 2, description: 'משתמשים, תפקידים, הרשאות וקטלוגים' },
    ],
  },
];

export const allNavItems: NavItem[] = navGroups.flatMap((g) => g.items);

/** The four most-used destinations shown in the mobile bottom bar. */
export const mobilePrimaryPaths = ['/', '/wheelchairs', '/scan', '/assignments'];
