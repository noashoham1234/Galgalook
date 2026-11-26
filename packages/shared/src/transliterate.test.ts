import { describe, expect, it } from 'vitest';
import { formatEnglishName, patientFormSchema } from './patients.ts';
import { transliterateHebrewName } from './transliterate.ts';

describe('Hebrew → English name suggestion', () => {
  it('uses the usual spelling of common names', () => {
    expect(transliterateHebrewName('כהן')).toBe('Cohen');
    expect(transliterateHebrewName('נועה')).toBe('Noa');
    expect(transliterateHebrewName(' דוד  לוי ')).toBe('David Levi');
    expect(transliterateHebrewName('הדגמה')).toBe('Hadgama');
  });

  it('spells other names by letter rules (a suggestion to correct)', () => {
    expect(transliterateHebrewName('גרינברג')).toBe('Grinberg');
    expect(transliterateHebrewName('שלומוביץ')).toBe('Shlomovitz');
    expect(transliterateHebrewName('גולדשטיין')).toBe('Goldshteyn');
    expect(transliterateHebrewName('אוחנה')).toBe('Ohana');
    expect(transliterateHebrewName('דן')).toBe('Dan');
    expect(transliterateHebrewName("ג'ורג'")).toMatch(/^J/);
    expect(transliterateHebrewName('בן-חיים')).toBe('Ben-Haim');
    expect(transliterateHebrewName('Dana')).toBe('Dana');
  });

  it('always returns only Latin letters, spaces and hyphens', () => {
    for (const name of ['מטופל/ת 07', 'אבגדהוזחטיכלמנסעפצקרשת', 'ךםןףץ', 'ע״ע']) {
      expect(transliterateHebrewName(name)).toMatch(/^[A-Za-z0-9 -]*$/);
    }
  });
});

describe('English name on the label', () => {
  it('"LASTNAME FIRSTNAME" in capitals; null without an English name', () => {
    expect(formatEnglishName({ firstNameEn: 'Noa', lastNameEn: 'Shoham' })).toBe('SHOHAM NOA');
    expect(formatEnglishName({ firstNameEn: null, lastNameEn: 'Cohen' })).toBe('COHEN');
    expect(formatEnglishName({ firstNameEn: ' ', lastNameEn: null })).toBeNull();
  });

  it('the form accepts empty or Latin English names only', () => {
    const base = { firstName: 'נועה', lastName: 'שהם', departmentId: 'd', active: true };
    expect(patientFormSchema.parse({ ...base, firstNameEn: '', lastNameEn: "O'Brien" })).toMatchObject({ firstNameEn: null, lastNameEn: "O'Brien" });
    expect(patientFormSchema.parse(base)).toMatchObject({ firstNameEn: null, lastNameEn: null });
    expect(patientFormSchema.safeParse({ ...base, firstNameEn: 'נועה' }).success).toBe(false);
  });
});
