import { describe, expect, it } from 'vitest';
import { changePasswordSchema, cleanFullName, fullNameSchema, normalizeLoginName, passwordSchema } from './auth.ts';

const message = (result: { success: boolean; error?: { issues: Array<{ message: string }> } }) =>
  result.success ? null : result.error!.issues[0]!.message;

describe('full name = login name', () => {
  it('accepts Hebrew and English names with spaces, digits, hyphen and apostrophes', () => {
    for (const name of ['נועה שהם', 'Dana Levi', 'נועה שהם 2', "ג'ורג' בן-דוד", 'D. Levi']) {
      expect(fullNameSchema.safeParse(name).success, name).toBe(true);
    }
  });

  it('cleans spaces; the login key also ignores English case', () => {
    expect(fullNameSchema.parse('  נועה   שהם ')).toBe('נועה שהם');
    expect(cleanFullName(' Dana	 Levi ')).toBe('Dana Levi');
    expect(normalizeLoginName('  DANA   levi ')).toBe('dana levi');
    expect(normalizeLoginName('נועה  שהם')).toBe(normalizeLoginName('נועה שהם'));
  });

  it('rejects symbols and a too-short name with a Hebrew message', () => {
    for (const name of ['dana@x', 'a<b', 'x', '   ']) {
      expect(fullNameSchema.safeParse(name).success, name).toBe(false);
    }
    expect(message(fullNameSchema.safeParse('dana@x'))).toContain('אותיות בעברית או באנגלית');
  });
});

describe('passwords', () => {
  it('requires at least 10 characters', () => {
    expect(message(passwordSchema.safeParse('short'))).toBe('הסיסמה צריכה להכיל לפחות 10 תווים');
    expect(passwordSchema.safeParse('long-enough-1').success).toBe(true);
  });

  it('change password: confirmation must match and the new one must differ', () => {
    const base = { currentPassword: 'old-password-1', newPassword: 'new-password-1', confirmPassword: 'new-password-1' };
    expect(changePasswordSchema.safeParse(base).success).toBe(true);
    expect(message(changePasswordSchema.safeParse({ ...base, confirmPassword: 'other-password' }))).toBe('הסיסמאות אינן זהות');
    expect(
      message(changePasswordSchema.safeParse({ ...base, newPassword: 'old-password-1', confirmPassword: 'old-password-1' })),
    ).toBe('הסיסמה החדשה צריכה להיות שונה מהנוכחית');
  });
});
