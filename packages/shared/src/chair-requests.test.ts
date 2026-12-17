import { describe, expect, it } from 'vitest';
import { canChangeRequestStatus, changeRequestStatusSchema, requestHistory } from './chair-requests.ts';

const r = (id: string, model: string, size: string, status: 'open' | 'ordered' | 'received' | 'cancelled', changed: string | null) => ({
  id,
  modelId: model,
  modelName: model,
  seatSizeId: size,
  seatSizeLabel: size,
  status,
  createdAt: '2026-11-01T08:00:00.000Z',
  statusChangedAt: changed,
});

describe('"הוזמן" was removed (2026-12-17)', () => {
  it('nothing moves into it; an old one can still be received or cancelled', () => {
    expect(canChangeRequestStatus('open', 'ordered')).toBe(false);
    expect(changeRequestStatusSchema.safeParse({ status: 'ordered' }).success).toBe(false);
    expect(canChangeRequestStatus('open', 'received')).toBe(true);
    expect(canChangeRequestStatus('ordered', 'received')).toBe(true);
    expect(canChangeRequestStatus('ordered', 'cancelled')).toBe(true);
  });
});

describe('requestHistory ("בקשות לכיסאות" → "היסטוריה")', () => {
  it('lists handled requests, newest change first, with counts per model and size (Hebrew names first, as in "he" order); an old "הוזמן" request is still waiting', () => {
    const { rows, summary } = requestHistory([
      r('1', 'TIS', '45X40', 'open', null),
      r('2', 'TIS', '45X40', 'ordered', '2026-12-01T08:00:00.000Z'),
      r('3', 'TIS', '45X40', 'received', '2026-12-02T08:00:00.000Z'),
      r('4', 'TIS', '45X40', 'received', '2026-11-20T08:00:00.000Z'),
      r('5', 'ריקליינר', '51X40', 'cancelled', '2026-11-25T08:00:00.000Z'),
    ]);
    expect(rows.map((x) => x.id)).toEqual(['3', '5', '4']);
    expect(summary).toEqual([
      { modelId: 'ריקליינר', modelName: 'ריקליינר', seatSizeId: '51X40', seatSizeLabel: '51X40', received: 0, cancelled: 1 },
      { modelId: 'TIS', modelName: 'TIS', seatSizeId: '45X40', seatSizeLabel: '45X40', received: 2, cancelled: 0 },
    ]);
  });
});
