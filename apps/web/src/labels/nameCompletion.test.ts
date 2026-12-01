// @vitest-environment node
import type { NameLabelPatient } from '@galgalook/shared';
import { describe, expect, it } from 'vitest';
import { completedPatient, partsToCheck, suggest } from './nameCompletion.ts';

/** A fictional patient. */
const patient = (over: Partial<NameLabelPatient> = {}): NameLabelPatient => ({
  id: 'p1',
  firstName: 'נעה',
  lastName: 'חדשה',
  firstNameEn: 'Noa',
  lastNameEn: 'Hadasha',
  displayName: 'חדשה נעה',
  departmentName: 'ספיר',
  englishName: 'HADASHA NOA',
  firstNameEnAuto: false,
  lastNameEnAuto: false,
  accessories: [],
  ...over,
});

describe('name completions before printing', () => {
  it('a checked name needs nothing', () => {
    expect(partsToCheck(patient())).toEqual([]);
  });

  it('an English part suggested automatically and not checked is listed, with its stored value (2026-12-01)', () => {
    const p = patient({ lastNameEnAuto: true });
    expect(partsToCheck(p)).toEqual(['lastNameEn']);
    expect(suggest(p, 'lastNameEn')).toBe('Hadasha');
    expect(completedPatient(p, { lastNameEn: 'Hadasa' }).englishName).toBe('HADASA NOA');
  });

  it('a missing part is suggested from the other language', () => {
    const p = patient({ lastNameEn: null, englishName: 'NOA' });
    expect(partsToCheck(p)).toEqual(['lastNameEn']);
    expect(completedPatient(p).englishName).toBe('HADASHA NOA');
  });
});
