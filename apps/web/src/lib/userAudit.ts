import { formatMobilePhone, type UserAuditEntry, type UserRole } from '@galgalook/shared';
import { roleLabels } from '../i18n/he.ts';

/**
 * One Hebrew sentence per entry of the user-changes log, e.g.
 * "דנה לוי שינה/תה את התפקיד של יוסי כהן". Changes are listed separately (describeChanges).
 */
export function describeAuditEntry(entry: UserAuditEntry): string {
  const actor = entry.actor?.fullName ?? 'הגדרה ראשונית';
  const target = entry.target?.fullName ?? 'משתמש/ת';
  switch (entry.action) {
    case 'user.bootstrap':
      return `נוצר/ה המשתמש/ת הראשון/ה במערכת: ${target}`;
    case 'user.created':
      return `${actor} הוסיף/ה את ${target}`;
    case 'user.updated':
      return `${actor} עדכן/ה את הפרטים של ${target}`;
    case 'user.deactivated':
      return `${actor} השבית/ה את ${target}`;
    case 'user.reactivated':
      return `${actor} הפעיל/ה מחדש את ${target}`;
    case 'user.deleted':
      return `${actor} מחק/ה את ${target}`;
    case 'user.password_reset':
      return `${actor} איפס/ה את הסיסמה של ${target}`;
    case 'user.sessions_revoked':
      return `${actor} ניתק/ה את ${target} מכל המכשירים`;
    case 'auth.password_changed':
      return `${target} החליף/ה סיסמה`;
    case 'auth.logout_all':
      return `${target} יצא/ה מכל המכשירים`;
    case 'auth.password_reset_request_handled':
      return `${actor} טיפל/ה בבקשת איפוס הסיסמה של ${target}`;
    case 'auth.password_reset_requested':
      return `${target} ביקש/ה איפוס סיסמה ("שכחתי סיסמה")`;
    default:
      return `${actor}: ${entry.action}`;
  }
}

/** `username` appears only in entries from before full-name login (2026-11-26). */
const FIELD_LABELS: Record<string, string> = { role: 'תפקיד', fullName: 'שם מלא', mobilePhone: 'טלפון נייד', departments: 'המחלקות שלי', username: 'שם משתמש' };

function valueLabel(field: string, value: unknown): string {
  if (field === 'role' && typeof value === 'string' && value in roleLabels) return roleLabels[value as UserRole];
  if (field === 'mobilePhone') return typeof value === 'string' ? formatMobilePhone(value) : 'ללא';
  if (field === 'departments') return Array.isArray(value) && value.length ? value.join(', ') : 'ללא';
  return String(value);
}

/** Before → after lines, e.g. "תפקיד: פיזיותרפיסט/ית ← מנהל/ת מוסד". New users list their initial values. */
export function describeChanges(entry: UserAuditEntry): string[] {
  const before = entry.before ?? {};
  const after = entry.after ?? {};
  return Object.keys(FIELD_LABELS)
    .filter((field) => field in after)
    .map((field) =>
      field in before
        ? `${FIELD_LABELS[field]}: ${valueLabel(field, before[field])} ← ${valueLabel(field, after[field])}`
        : `${FIELD_LABELS[field]}: ${valueLabel(field, after[field])}`,
    );
}
