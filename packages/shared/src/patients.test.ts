import { describe, expect, it } from 'vitest';
import { sortPatients } from './patients.ts';

const p = (lastName: string | null, firstName: string | null, createdAt: string, en: [string | null, string | null] = [null, null]) => ({
  lastName,
  firstName,
  lastNameEn: en[0],
  firstNameEn: en[1],
  createdAt,
});

describe('sortPatients', () => {
  const list = [
    p('לוי', 'דנה', '2026-01-03T10:00:00Z'),
    p('כהן', 'רון', '2026-01-05T10:00:00Z'),
    p('כהן', 'אבי', '2026-01-01T10:00:00Z'),
    p(null, null, '2026-01-02T10:00:00Z', ['Bloom', 'Ann']),
    p('כהן', 'אבי', '2025-12-01T10:00:00Z'),
  ];

  it('by name: last name, then first name; the same name – the older first; English-only names sorted by their English (after the Hebrew ones, Hebrew order)', () => {
    const sorted = sortPatients(list).map((x) => `${x.lastName ?? x.lastNameEn} ${x.firstName ?? x.firstNameEn} ${x.createdAt.slice(0, 10)}`);
    expect(sorted).toEqual(['כהן אבי 2025-12-01', 'כהן אבי 2026-01-01', 'כהן רון 2026-01-05', 'לוי דנה 2026-01-03', 'Bloom Ann 2026-01-02']);
  });

  it('newest first, without changing the list it was given', () => {
    expect(sortPatients(list, 'newest').map((x) => x.createdAt.slice(0, 10))).toEqual(['2026-01-05', '2026-01-03', '2026-01-02', '2026-01-01', '2025-12-01']);
    expect(list[0]!.lastName).toBe('לוי');
  });
});
