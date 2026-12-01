import { describe, expect, it } from 'vitest';
import type { ChairTitleParts } from '../api/types.ts';
import { chairTitle } from './chairTitle.ts';

const base: ChairTitleParts = {
  assetCode: 'WC-000005',
  lifecycle: 'active',
  condition: 'ready',
  patient: null,
  location: { id: 'loc-store-physio', name: 'מחסן פיזיותרפיה', type: 'storage' },
};
const patient = { displayName: 'מטופל/ת הדגמה 07', departmentName: 'ספיר' };
const ward = { id: 'loc-sapir', name: 'ספיר', type: 'department' as const };

describe('chairTitle', () => {
  it('assigned and ready: code – patient – department', () => {
    expect(chairTitle({ ...base, patient, location: ward })).toBe('WC-000005 – מטופל/ת הדגמה 07 – ספיר');
  });

  it('assigned and in repair: code – patient – department (the tag says "בתיקון")', () => {
    expect(chairTitle({ ...base, condition: 'in_repair', patient, location: ward })).toBe('WC-000005 – מטופל/ת הדגמה 07 – ספיר');
  });

  it('unassigned and available: code – פנוי – storage room', () => {
    expect(chairTitle(base)).toBe('WC-000005 – פנוי – מחסן פיזיותרפיה');
  });

  it('unassigned and in repair: code – storage room (the tag says "בתיקון")', () => {
    expect(chairTitle({ ...base, condition: 'in_repair' })).toBe('WC-000005 – מחסן פיזיותרפיה');
  });

  it('retired: code – הוצא משימוש', () => {
    expect(chairTitle({ ...base, lifecycle: 'retired', condition: 'in_repair', location: null })).toBe(
      'WC-000005 – הוצא משימוש',
    );
  });
});
