import { describe, expect, it } from 'vitest';
import { assignedWheelchairFormSchema, wheelchairFormSchema, type WheelchairFormInput } from './schemas.ts';

const valid: WheelchairFormInput = {
  modelId: 'model-tis',
  seatSizeId: 'size-45x40',
  condition: 'ready',
  storageLocationId: 'loc-store-physio',
  manufacturer: '',
  serialNumber: '',
  acquisitionDate: '',
  footrestType: '',
  armrestType: '',
  accessoryIds: [],
  notes: '  ',
};

const firstMessage = (input: unknown) => {
  const result = wheelchairFormSchema.safeParse(input);
  return result.success ? null : result.error.issues[0]?.message;
};

describe('wheelchairFormSchema', () => {
  it('accepts the required fields only and turns empty optional fields into null', () => {
    const result = wheelchairFormSchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toMatchObject({
        manufacturer: null,
        serialNumber: null,
        acquisitionDate: null,
        footrestType: null,
        armrestType: null,
        notes: null,
      });
    }
  });

  it('accepts filled optional fields', () => {
    const result = wheelchairFormSchema.safeParse({
      ...valid,
      manufacturer: 'יצרן הדגמה',
      acquisitionDate: '2022-03-15',
      footrestType: 'elevating',
      armrestType: 'flip_up',
    });
    expect(result.success).toBe(true);
  });

  it('requires a model and a seat size, in Hebrew', () => {
    expect(firstMessage({ ...valid, modelId: '' })).toBe('יש לבחור דגם');
    expect(firstMessage({ ...valid, seatSizeId: '' })).toBe('יש לבחור מידה');
  });

  it('requires a storage room for an unassigned chair', () => {
    expect(firstMessage({ ...valid, storageLocationId: '' })).toBe('יש לבחור מחסן');
  });

  it('accepts a past or a future acquisition date, but not a broken one', () => {
    expect(firstMessage({ ...valid, acquisitionDate: '2999-01-01' })).toBeNull();
    expect(firstMessage({ ...valid, acquisitionDate: '2001-05-20' })).toBeNull();
    expect(firstMessage({ ...valid, acquisitionDate: '2026-13-40' })).toBe('יש להזין תאריך רכישה תקין');
  });
});

describe('assignedWheelchairFormSchema', () => {
  it('does not require a storage room and always stores none', () => {
    const result = assignedWheelchairFormSchema.safeParse({ ...valid, storageLocationId: 'loc-store-physio' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.storageLocationId).toBeNull();
    expect(assignedWheelchairFormSchema.safeParse({ ...valid, storageLocationId: '' }).success).toBe(true);
  });
});
