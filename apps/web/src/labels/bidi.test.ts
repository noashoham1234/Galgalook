import { describe, expect, it } from 'vitest';
import { toVisual, visualRuns } from './bidi.ts';

describe('visual order for printed Hebrew lines', () => {
  it('reverses Hebrew words and their order', () => {
    expect(toVisual('גלגלוק')).toBe('קולגלג');
    expect(toVisual('מחלקת ספיר')).toBe('ריפס תקלחמ');
  });

  it('keeps Latin words and numbers left to right, at the right place', () => {
    expect(toVisual('WC-000005')).toBe('WC-000005');
    expect(toVisual('כיסא WC-000005')).toBe('WC-000005 אסיכ');
    expect(toVisual('דגם TIS · 45X40')).toBe('TIS · 45X40 םגד');
  });

  it('a colon after a Hebrew word stays at its end (left side when drawn)', () => {
    expect(toVisual('ציוד נלווה: כרית ויסקואלסטית')).toBe('תיטסלאוקסיו תירכ :הוולנ דויצ');
  });

  it('mirrors brackets inside Hebrew', () => {
    expect(toVisual('כרית (גדולה)')).toBe('(הלודג) תירכ');
  });

  it('marks runs so each can use the right font', () => {
    expect(visualRuns('כיסא TIS')).toEqual([
      { text: 'TIS', rtl: false },
      { text: ' אסיכ', rtl: true },
    ]);
  });
});
