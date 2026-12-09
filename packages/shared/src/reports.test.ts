import { describe, expect, it } from 'vitest';
import { formatReportDate, jerusalemDayStart, periodLabel, periodRange, reportFileName, reportFileTitle, reportQuerySchema } from './reports.ts';

describe('report periods (calendar year)', () => {
  it('quarters, halves and the year: first day, the day after, the last day', () => {
    expect(periodRange(2026, 'q1')).toEqual({ start: '2026-01-01', end: '2026-04-01', lastDay: '2026-03-31' });
    expect(periodRange(2026, 'q2')).toEqual({ start: '2026-04-01', end: '2026-07-01', lastDay: '2026-06-30' });
    expect(periodRange(2026, 'q4')).toEqual({ start: '2026-10-01', end: '2027-01-01', lastDay: '2026-12-31' });
    expect(periodRange(2026, 'h1')).toEqual({ start: '2026-01-01', end: '2026-07-01', lastDay: '2026-06-30' });
    expect(periodRange(2028, 'year')).toEqual({ start: '2028-01-01', end: '2029-01-01', lastDay: '2028-12-31' });
    expect(periodLabel(2026, 'q2')).toBe('רבעון 2 (אפריל–יוני) 2026');
  });

  it('a day starts at midnight in Israel – winter (+2) and summer (+3)', () => {
    expect(jerusalemDayStart('2026-01-01').toISOString()).toBe('2025-12-31T22:00:00.000Z');
    expect(jerusalemDayStart('2026-07-01').toISOString()).toBe('2026-06-30T21:00:00.000Z');
    // The days summer time starts and ends.
    expect(jerusalemDayStart('2026-03-27').toISOString()).toBe('2026-03-26T22:00:00.000Z');
    expect(jerusalemDayStart('2026-10-25').toISOString()).toBe('2026-10-24T21:00:00.000Z');
  });

  it('dates as DD/MM/YYYY in Israel time', () => {
    expect(formatReportDate('2026-03-31')).toBe('31/03/2026');
    expect(formatReportDate(new Date('2026-03-31T22:30:00Z'))).toBe('01/04/2026');
  });

  it('the query: kind, year, period, optional department', () => {
    expect(reportQuerySchema.parse({ kind: 'inventory', year: '2026', period: 'q1' })).toEqual({ kind: 'inventory', year: 2026, period: 'q1', departmentId: null, includeNames: false });
    // "כולל שמות מטופלים": from the address ("1" / "true") or a JSON body (true); anything else = off.
    for (const v of ['1', 'true', true]) expect(reportQuerySchema.parse({ kind: 'inventory', year: 2026, period: 'q1', includeNames: v }).includeNames).toBe(true);
    for (const v of ['0', 'false', false, '']) expect(reportQuerySchema.parse({ kind: 'inventory', year: 2026, period: 'q1', includeNames: v }).includeNames).toBe(false);
    expect(reportQuerySchema.safeParse({ kind: 'x', year: '2026', period: 'q1' }).success).toBe(false);
    expect(reportQuerySchema.safeParse({ kind: 'inventory', year: '1999', period: 'q1' }).success).toBe(false);
  });

  it('the file name has no characters Windows refuses', () => {
    expect(reportFileName({ title: 'א/ב\\ג:ד', periodLabel: 'שנה שלמה 2026', department: null }, 'xlsx')).toBe('א-ב-ג-ד – שנה שלמה 2026.xlsx');
  });

  it('the file / print title', () => {
    expect(reportFileTitle({ title: 'רכישות', periodLabel: 'שנה שלמה 2026', department: { id: 'x', name: 'ספיר' } })).toBe('רכישות – שנה שלמה 2026 – מחלקת ספיר');
  });
});
