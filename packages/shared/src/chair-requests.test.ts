import { describe, expect, it } from 'vitest';
import { requestHistory } from './chair-requests.ts';

const r = (id: string, model: string, size: string, status: 'open' | 'ordered' | 'received' | 'cancelled', changed: string | null, ordered = false) => ({
  id,
  modelId: model,
  modelName: model,
  seatSizeId: size,
  seatSizeLabel: size,
  status,
  createdAt: '2026-11-01T08:00:00.000Z',
  statusChangedAt: changed,
  orderedAt: ordered ? '2026-11-15T08:00:00.000Z' : null,
});

describe('requestHistory ("בקשות לכיסאות" → "היסטוריה")', () => {
  it('lists handled requests, newest change first, with counts per model and size – "הוזמנו" includes ordered requests received later, "התקבלו" = of those (Hebrew names first, as in "he" order)', () => {
    const { rows, summary } = requestHistory([
      r('1', 'TIS', '45X40', 'open', null),
      r('2', 'TIS', '45X40', 'ordered', '2026-12-01T08:00:00.000Z', true),
      r('3', 'TIS', '45X40', 'received', '2026-12-02T08:00:00.000Z', true),
      r('4', 'TIS', '45X40', 'received', '2026-11-20T08:00:00.000Z'),
      r('5', 'ריקליינר', '51X40', 'cancelled', '2026-11-25T08:00:00.000Z'),
    ]);
    expect(rows.map((x) => x.id)).toEqual(['3', '2', '5', '4']);
    expect(summary).toEqual([
      { modelId: 'ריקליינר', modelName: 'ריקליינר', seatSizeId: '51X40', seatSizeLabel: '51X40', ordered: 0, received: 0, cancelled: 1 },
      { modelId: 'TIS', modelName: 'TIS', seatSizeId: '45X40', seatSizeLabel: '45X40', ordered: 2, received: 1, cancelled: 0 },
    ]);
  });
});
