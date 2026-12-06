import { describe, expect, it } from 'vitest';
import { countResultText, stocktakeResult, stocktakeTitle } from './stocktake.ts';

describe('stocktake results', () => {
  it('unknown barcode, not counted, here, elsewhere – never "missing"', () => {
    expect(stocktakeResult({ wheelchairId: null, expectedLocationId: null, foundLocationId: 'a' })).toBe('unknown');
    expect(stocktakeResult({ wheelchairId: 'c', expectedLocationId: 'a', foundLocationId: null })).toBe('not_counted');
    expect(stocktakeResult({ wheelchairId: 'c', expectedLocationId: 'a', foundLocationId: 'a' })).toBe('here');
    expect(stocktakeResult({ wheelchairId: 'c', expectedLocationId: 'a', foundLocationId: 'b' })).toBe('elsewhere');
    expect(stocktakeResult({ wheelchairId: 'c', expectedLocationId: null, foundLocationId: 'b' })).toBe('elsewhere');
  });
  it('words on the screen', () => {
    expect(stocktakeTitle({ stocktakeNumber: 3, place: null })).toBe('ספירה 3 · כל המוסד');
    const item = { id: 'i', chair: { id: 'c', assetCode: 'WC-5', modelName: 'TIS', seatSizeLabel: '45X45' }, scannedText: null, countedAt: null, countedBy: null };
    const summary = { here: 0, elsewhere: 0, notCounted: 0, unknown: 0, expected: 0 };
    expect(countResultText({ item: { ...item, result: 'here', expectedPlace: 'מחסן', foundPlace: 'מחסן' }, repeat: false, summary })).toBe('WC-5 – נמצא במקום');
    expect(countResultText({ item: { ...item, result: 'here', expectedPlace: 'מחסן', foundPlace: 'מחסן' }, repeat: true, summary })).toBe('WC-5 כבר נספר');
    expect(countResultText({ item: { ...item, result: 'elsewhere', expectedPlace: 'ספיר', foundPlace: 'מחסן' }, repeat: false, summary })).toBe(
      'WC-5 – נמצא במקום אחר (לפי המערכת: ספיר)',
    );
  });
});
