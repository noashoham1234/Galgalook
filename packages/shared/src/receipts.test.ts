import { describe, expect, it } from 'vitest';
import { assetCodeRanges, overReceivedLines, receiveFromOrderSchema, receiveWithoutOrderSchema } from './receipts.ts';

describe('assetCodeRanges', () => {
  it('joins consecutive codes into ranges', () => {
    expect(assetCodeRanges([7, 5, 6, 9, 12, 11])).toBe('WC-5 – WC-7, WC-9, WC-11 – WC-12');
    expect(assetCodeRanges([3])).toBe('WC-3');
    expect(assetCodeRanges([])).toBe('');
  });
});

describe('overReceivedLines', () => {
  it('lists only the lines that would pass what was ordered', () => {
    const order = [
      { id: 'a', quantity: 3, received: 1 },
      { id: 'b', quantity: 1, received: 1 },
    ];
    expect(
      overReceivedLines(
        [
          { orderLineId: 'a', quantity: 2 },
          { orderLineId: 'b', quantity: 1 },
        ],
        order,
      ),
    ).toEqual([{ orderLineId: 'b', quantity: 1, remaining: 0 }]);
  });
});

describe('receiving forms', () => {
  const base = { idempotencyKey: 'key-12345', storageLocationId: 's', receivedOn: '2026-12-03' };
  it('from an order: at least one chair, at most 200 in all', () => {
    const lines = (...q: number[]) => q.map((quantity, i) => ({ orderLineId: `l${i}`, quantity }));
    expect(receiveFromOrderSchema.safeParse({ ...base, source: 'order', orderId: 'o', lines: lines(0, 0) }).success).toBe(false);
    expect(receiveFromOrderSchema.safeParse({ ...base, source: 'order', orderId: 'o', lines: lines(150, 51) }).success).toBe(false);
    const ok = receiveFromOrderSchema.parse({ ...base, source: 'order', orderId: 'o', lines: [{ orderLineId: 'l', quantity: '2', serialNumbers: ['A', ' '] }] });
    expect(ok.lines[0]).toMatchObject({ quantity: 2, serialNumbers: ['A', null] });
    expect(ok.allowOverReceive).toBe(false);
  });
  it('without an order: "אחר" needs a note; more serial numbers than chairs is refused', () => {
    const donation = { ...base, source: 'donation', modelId: 'm', seatSizeId: 's', quantity: 1 };
    expect(receiveWithoutOrderSchema.safeParse(donation).success).toBe(true);
    expect(receiveWithoutOrderSchema.safeParse({ ...donation, source: 'other' }).success).toBe(false);
    expect(receiveWithoutOrderSchema.safeParse({ ...donation, source: 'other', note: 'ממוסד אחר' }).success).toBe(true);
    expect(receiveWithoutOrderSchema.safeParse({ ...donation, serialNumbers: ['1', '2'] }).success).toBe(false);
  });
});
