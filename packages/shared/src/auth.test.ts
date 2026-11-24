import { describe, expect, it } from 'vitest';
import { changePasswordSchema, normalizeUsername, passwordSchema, usernameSchema } from './auth.ts';

const message = (result: { success: boolean; error?: { issues: Array<{ message: string }> } }) =>
  result.success ? null : result.error!.issues[0]!.message;

describe('usernames', () => {
  it('accepts Hebrew and English letters, digits, dot, dash and underscore', () => {
    for (const name of ['dana.levi', 'דנה', 'דנה_לוי-2', 'Physio_01', 'יוסי.כהן']) {
      expect(usernameSchema.safeParse(name).success).toBe(true);
    }
  });

  it('normalizes case and spaces, so Dana and dana are the same user', () => {
    expect(normalizeUsername('  Dana.Levi ')).toBe('dana.levi');
    expect(usernameSchema.parse(' DANA ')).toBe('dana');
  });

  it('rejects spaces, other scripts and symbols with a Hebrew message', () => {
    for (const name of ['dana levi', 'дана', 'dana@x', 'ab']) {
      expect(usernameSchema.safeParse(name).success).toBe(false);
    }
    expect(message(usernameSchema.safeParse('dana levi'))).toContain('אותיות בעברית או באנגלית');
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
