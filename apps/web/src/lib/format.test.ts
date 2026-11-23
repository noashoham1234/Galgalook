import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatRelative } from './format.ts';

describe('format helpers', () => {
  it('formats dates day-first', () => {
    expect(formatDate('2026-03-07')).toBe('07/03/2026');
    expect(formatDateTime('2026-03-07T10:05:00Z')).toBe('07/03/2026 12:05'); // Israel time (UTC+2)
  });

  it('formats relative time in Hebrew without the ICU "(2)" suffix', () => {
    const now = new Date('2026-11-20T10:00:00Z');
    expect(formatRelative('2026-11-17T10:00:00Z', now)).toBe('לפני 3 ימים');
    expect(formatRelative('2026-09-21T10:00:00Z', now)).not.toContain('(');
  });
});
