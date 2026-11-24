import { describe, expect, it } from 'vitest';
import { daysLabel, rememberMeHint } from './rememberMeHint.ts';

describe('remember-me hint', () => {
  it('writes the number of days in natural Hebrew', () => {
    expect([1, 2, 7, 14, 30].map(daysLabel)).toEqual(['יום אחד', 'יומיים', '7 ימים', '14 יום', '30 יום']);
  });

  it('uses the server setting, or a general wording before it loads', () => {
    expect(rememberMeHint(14)).toBe('החיבור יישאר פעיל 14 יום ויתחדש בכל שימוש. לא לסמן במחשב משותף.');
    expect(rememberMeHint(undefined)).toContain('לתקופה ארוכה');
  });
});
