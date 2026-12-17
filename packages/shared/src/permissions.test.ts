import { describe, expect, it } from 'vitest';
import { can, createUserSchema, PERMISSIONS, updateUserSchema, formatMobilePhone, normalizeMobilePhone, smsLink, temporaryPasswordMessage, whatsAppLink } from './permissions.ts';

describe('permissions (spec matrix)', () => {
  it('physiotherapist: edits chairs, assignments, patients, labels; no retire, users or request handling; reports since 6a', () => {
    expect(can('physiotherapist', 'chairs.edit')).toBe(true);
    expect(can('physiotherapist', 'assignments.manage')).toBe(true);
    expect(can('physiotherapist', 'patients.edit')).toBe(true);
    expect(can('physiotherapist', 'labels.print')).toBe(true);
    expect(can('physiotherapist', 'requests.create')).toBe(true);
    expect(can('physiotherapist', 'reports.view')).toBe(true);
    for (const p of ['chairs.retire', 'users.manage', 'requests.manage', 'qr.rotate'] as const) {
      expect(can('physiotherapist', p)).toBe(false);
    }
  });

  it('physio manager: everything – except sending a "פנייה לפיזיותרפיה" and the management dashboard (management only)', () => {
    for (const p of Object.keys(PERMISSIONS) as Array<keyof typeof PERMISSIONS>) {
      expect(can('physio_manager', p)).toBe(p !== 'physioRequests.send' && p !== 'dashboard.management');
    }
  });

  it('management: users, reports and adding chairs; no other change to inventory', () => {
    expect(can('management', 'users.manage')).toBe(true);
    expect(can('management', 'reports.view')).toBe(true);
    // "הוספת כיסאות" (2026-12-15) – but no stocktake.
    expect(can('management', 'chairs.add')).toBe(true);
    expect(can('management', 'stocktake.count')).toBe(false);
    for (const p of ['chairs.edit', 'chairs.retire', 'assignments.manage', 'patients.edit', 'labels.print', 'requests.create'] as const) {
      expect(can('management', p)).toBe(false);
    }
    // "מנהל/ת מוסד" (2026-12-17): no "בקשות לכיסאות" screen, "ציוד נלווה" or "תחזוקה"; "הגדרות מוסד" and names in reports stay.
    for (const p of ['requests.manage', 'accessories.view', 'maintenance.view'] as const) expect(can('management', p)).toBe(false);
    for (const p of ['settings.edit', 'reports.names', 'physioRequests.send'] as const) expect(can('management', p)).toBe(true);
  });

  it('"הנהלה בכירה" (2026-12-17): its dashboard and reports – without patient names – and nothing else', () => {
    for (const p of Object.keys(PERMISSIONS) as Array<keyof typeof PERMISSIONS>) {
      expect(can('senior_management', p), p).toBe(p === 'reports.view' || p === 'dashboard.management');
    }
  });

  it('nobody without a role', () => {
    expect(can(null, 'chairs.edit')).toBe(false);
  });
});

describe('user schemas', () => {
  it('create: full name (cleaned), role and an optional mobile phone', () => {
    expect(createUserSchema.parse({ fullName: ' יוסי  כהן ', role: 'management' })).toEqual({
      fullName: 'יוסי כהן',
      role: 'management',
      mobilePhone: null,
      departmentIds: [],
    });
    expect(createUserSchema.parse({ fullName: 'יוסי', role: 'management', mobilePhone: '052-765 4321' }).mobilePhone).toBe('+972527654321');
    expect(createUserSchema.safeParse({ fullName: 'יוסי', role: 'admin' }).success).toBe(false);
    expect(createUserSchema.safeParse({ fullName: 'יוסי', role: 'management', mobilePhone: '03-1234567' }).success).toBe(false);
  });

  it('update: at least one field', () => {
    expect(updateUserSchema.safeParse({}).success).toBe(false);
    expect(updateUserSchema.safeParse({ role: 'physiotherapist' }).success).toBe(true);
  });
});

describe('mobile phone and the ready-made temporary-password message', () => {
  it('normalizes Israeli mobile numbers in common forms', () => {
    for (const v of ['0501234567', '050-123-4567', '050 1234567', '+972 50-123-4567', '972501234567', '00972501234567', '+972 050 1234567']) {
      expect(normalizeMobilePhone(v), v).toBe('+972501234567');
    }
    for (const v of ['03-1234567', '05012345', 'abc', '050-123-4567x']) expect(normalizeMobilePhone(v), v).toBeNull();
    expect(normalizeMobilePhone('+44 7700 900123')).toBe('+447700900123');
    expect(formatMobilePhone('+972501234567')).toBe('050-123-4567');
  });

  it('builds the two messages (new user / reset), bold only in WhatsApp, and the links (nothing is sent by the system)', () => {
    expect(temporaryPasswordMessage('נועה שהם', 'jq9c-8ht3-aif6', 'created', 'whatsapp')).toBe(
      ['שלום נועה שהם,', 'נפתח לך משתמש במערכת Wheelit!', 'שם לכניסה: *נועה שהם*', 'סיסמה זמנית לכניסה: *jq9c-8ht3-aif6*', 'בכניסה הראשונה תתבקש/י לבחור סיסמה חדשה.', 'יום טוב 😊'].join('\n'),
    );
    expect(temporaryPasswordMessage('נועה שהם', 'jq9c-8ht3-aif6', 'reset', 'sms')).toBe(
      ['שלום נועה שהם,', 'הסיסמה שלך במערכת Wheelit אופסה.', 'שם לכניסה: נועה שהם', 'סיסמה זמנית לכניסה: jq9c-8ht3-aif6', 'בכניסה הבאה תתבקש/י לבחור סיסמה חדשה.', 'יום טוב 😊'].join('\n'),
    );
    expect(whatsAppLink('+972501234567', 'שלום', 'phone')).toBe('https://wa.me/972501234567?text=%D7%A9%D7%9C%D7%95%D7%9D');
    expect(whatsAppLink('+972501234567', 'a b', 'computer')).toBe('https://web.whatsapp.com/send?phone=972501234567&text=a%20b');
    expect(smsLink('+972501234567', 'a b')).toBe('sms:+972501234567?&body=a%20b');
  });

});
