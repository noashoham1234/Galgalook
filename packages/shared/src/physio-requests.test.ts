import { describe, expect, it } from 'vitest';
import { daysText, durationText } from './physio-requests.ts';

describe('daysText – rounded to half a day, in words', () => {
  it.each([
    [0, 'פחות מיום'],
    [0.74, 'פחות מיום'],
    [0.75, 'יום אחד'],
    [1.24, 'יום אחד'],
    [1.25, 'יום וחצי'],
    [1.74, 'יום וחצי'],
    [1.75, 'יומיים'],
    [2.24, 'יומיים'],
    [2.25, 'יומיים וחצי'],
    [2.74, 'יומיים וחצי'],
    [2.75, '3 ימים'],
    [3, '3 ימים'],
    [3.24, '3 ימים'],
    [3.25, '3 וחצי ימים'],
    [3.74, '3 וחצי ימים'],
    [3.75, '4 ימים'],
    [18.1, '18 ימים'],
  ])('%s days → %s', (days, text) => {
    expect(daysText(days)).toBe(text);
    expect(durationText(days * 24)).toBe(text);
  });

  it('nothing to average → a dash', () => {
    expect(daysText(null)).toBe('–');
    expect(durationText(null)).toBe('–');
  });
});
