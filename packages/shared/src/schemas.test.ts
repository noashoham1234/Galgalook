import { describe, expect, it } from 'vitest';
import { wheelchairFormSchema, type WheelchairFormInput } from './schemas.ts';

const valid: WheelchairFormInput = {
  modelId: 'model-1',
  categoryId: 'cat-manual',
  seatWidthCm: 45,
  seatDepthCm: 42,
  footrestType: 'swing_away',
  armrestType: 'removable',
  acquisitionDate: '2022-03-15',
  serialNumber: '',
  accessoryIds: [],
  notes: '  ',
  condition: 'ready',
  lastReportedLocationId: '',
};

describe('wheelchairFormSchema', () => {
  it('accepts valid input and normalises empty optional text to null', () => {
    const result = wheelchairFormSchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.serialNumber).toBeNull();
      expect(result.data.notes).toBeNull();
      expect(result.data.lastReportedLocationId).toBeNull();
    }
  });

  it('rejects out-of-range seat width with a Hebrew message', () => {
    const result = wheelchairFormSchema.safeParse({ ...valid, seatWidthCm: 10 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain('רוחב מושב');
    }
  });

  it('rejects a future acquisition date', () => {
    const result = wheelchairFormSchema.safeParse({ ...valid, acquisitionDate: '2999-01-01' });
    expect(result.success).toBe(false);
  });

  it('requires a model', () => {
    const result = wheelchairFormSchema.safeParse({ ...valid, modelId: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('יש לבחור דגם');
    }
  });
});
