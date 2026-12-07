import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeCsvBytes, matchSeatSize, parseCsv, parseImportDate, readChairsCsv } from './csv-import.ts';

const catalog = {
  models: [
    { id: 'tis', name: 'TIS', active: true },
    { id: 'rec', name: 'ריקליינר', active: true },
    { id: 'std', name: 'כס״ג רגיל', active: true },
    { id: 'dia', name: 'כורסא דיאיזה', active: true },
    { id: 'old', name: 'דגם ישן', active: false },
  ],
  seatSizes: [
    { id: '4040', widthCm: 40, depthCm: 40, active: true },
    { id: '4540', widthCm: 45, depthCm: 40, active: true },
    { id: '4545', widthCm: 45, depthCm: 45, active: true },
    { id: '5140', widthCm: 51, depthCm: 40, active: true },
  ],
  locations: [
    { id: 'phys', name: 'מחסן פיזיותרפיה', type: 'storage' as const, active: true },
    { id: 'lobby', name: 'מחסן מבואה', type: 'storage' as const, active: true },
    { id: 'entry', name: 'מחסן קומת כניסה', type: 'storage' as const, active: true },
    { id: 'sapir', name: 'ספיר', type: 'department' as const, active: true },
  ],
};
const sample = (name: string) => readFileSync(fileURLToPath(new URL(`../../../apps/web/public/samples/${name}`, import.meta.url)));

describe('parseCsv', () => {
  it('commas, semicolons, tabs, quotes, BOM, empty lines', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","he said ""hi"""\n\n')).toEqual([['a', 'b'], ['x, y', 'he said "hi"']]);
    expect(parseCsv('a;b;c\n1;2;3')).toEqual([['a', 'b', 'c'], ['1', '2', '3']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('Hebrew saved by an old Excel (windows-1255) is read too', () => {
    const bytes = new Uint8Array([0xf9, 0xec, 0xe5, 0xed]); // "שלום" in windows-1255
    expect(decodeCsvBytes(bytes)).toBe('שלום');
    expect(decodeCsvBytes(new TextEncoder().encode('שלום'))).toBe('שלום');
  });
});

describe('matching', () => {
  it('sizes in common spellings; dates DD/MM/YYYY or ISO', () => {
    for (const t of ['45X40', '45x40', '45/40', '45*40', '45 על 40', ' 45 - 40 ']) expect(matchSeatSize(t, catalog.seatSizes)).toBe('4540');
    expect(matchSeatSize('46X40', catalog.seatSizes)).toBeNull();
    expect(parseImportDate('1/2/2024')).toBe('2024-02-01');
    expect(parseImportDate('2025-12-31')).toBe('2025-12-31');
    expect(parseImportDate('31/02/2024')).toBeNull();
  });
});

describe('readChairsCsv', () => {
  it('the sample file (Excel quotes in "כס""ג"); a row with a problem is not taken', () => {
    const fromSample = readChairsCsv(parseCsv(decodeCsvBytes(sample('chairs-sample.csv'))), catalog);
    expect(fromSample.problems).toEqual([]);
    expect(fromSample.chairs.map((c) => [c.line, c.modelId, c.seatSizeId, c.storageLocationId, c.serialNumber, c.acquisitionDate])).toEqual([
      [2, 'tis', '4540', 'phys', 'SN-1001', '2024-12-31'],
      [3, 'rec', '4040', 'lobby', null, null],
      [4, 'std', '4545', 'entry', 'SN-1003', '2023-06-01'],
    ]);
    const r = readChairsCsv(parseCsv('דגם,מידה,מחסן,תאריך רכישה\nTIS,45X40,ספיר,\nTIS,45X40,מחסן מבואה,32/1/2024'), catalog);
    expect(r.chairs).toEqual([]);
    expect(r.problems.map((p) => p.problems[0])).toEqual(['מחסן לא מוכר: "ספיר"', 'תאריך לא תקין: "32/1/2024" (למשל 31/12/2025)']);
  });
});
