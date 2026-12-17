import { describe, expect, it } from 'vitest';
import { addChairsSchema, assetCodeRanges } from './receipts.ts';

describe('assetCodeRanges', () => {
  it('joins consecutive codes into ranges', () => {
    expect(assetCodeRanges([7, 5, 6, 9, 12, 11])).toBe('WC-5 – WC-7, WC-9, WC-11 – WC-12');
    expect(assetCodeRanges([3])).toBe('WC-3');
    expect(assetCodeRanges([])).toBe('');
  });
});

describe('addChairsSchema', () => {
  const base = { idempotencyKey: 'key-12345', storageLocationId: 's', receivedOn: '2026-12-07' };
  it('one or more models; at most 200 chairs; a past or future date; serial numbers per line', () => {
    const ok = addChairsSchema.parse({ ...base, lines: [{ modelId: 'm', seatSizeId: 's', quantity: '2', serialNumbers: ['A', ' '] }] });
    expect(ok.lines[0]).toMatchObject({ quantity: 2, serialNumbers: ['A', null] });
    expect(addChairsSchema.safeParse({ ...base, receivedOn: '2019-01-31', lines: [{ modelId: 'm', seatSizeId: 's', quantity: 1 }] }).success).toBe(true);
    expect(addChairsSchema.safeParse({ ...base, receivedOn: '2031-05-01', lines: [{ modelId: 'm', seatSizeId: 's', quantity: 1 }] }).success).toBe(true);
    expect(addChairsSchema.safeParse({ ...base, lines: [] }).success).toBe(false);
    expect(addChairsSchema.safeParse({ ...base, lines: [{ modelId: 'm', seatSizeId: 's', quantity: 150 }, { modelId: 'm', seatSizeId: 't', quantity: 51 }] }).success).toBe(false);
    expect(addChairsSchema.safeParse({ ...base, lines: [{ modelId: 'm', seatSizeId: 's', quantity: 1, serialNumbers: ['1', '2'] }] }).success).toBe(false);
  });

  it('waiting requests chosen for a line (2026-12-17): none by default, each once, at most one per chair', () => {
    const line = { modelId: 'm', seatSizeId: 's', quantity: 1 };
    expect(addChairsSchema.parse({ ...base, lines: [line] }).lines[0]!.requestIds).toEqual([]);
    expect(addChairsSchema.parse({ ...base, lines: [{ ...line, requestIds: ['a', 'a'] }] }).lines[0]!.requestIds).toEqual(['a']);
    const tooMany = addChairsSchema.safeParse({ ...base, lines: [{ ...line, requestIds: ['a', 'b'] }] });
    expect(tooMany.error?.issues[0]?.path).toEqual(['lines', 0, 'requestIds']);
  });
});
