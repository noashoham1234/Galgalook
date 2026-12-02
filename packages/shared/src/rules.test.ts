import { describe, expect, it } from 'vitest';
import {
  ASSET_CODE_PATTERN,
  ageInYears,
  deriveWheelchairStatus,
  formatAssetCode,
  isAssignable,
  chairCodeContainsNumber,
  compareSeatSizes,
  deriveChairLocationId,
  formatSeatSize,
  parseChairCodeQuery,
} from './rules.ts';

describe('deriveWheelchairStatus', () => {
  it('treats a ready, unassigned, active chair as available', () => {
    expect(
      deriveWheelchairStatus({ lifecycle: 'active', condition: 'ready', hasActiveAssignment: false }),
    ).toBe('available');
  });

  it('reports assigned when there is an active assignment', () => {
    expect(
      deriveWheelchairStatus({ lifecycle: 'active', condition: 'ready', hasActiveAssignment: true }),
    ).toBe('assigned');
  });

  it('gives retirement priority over everything else', () => {
    expect(
      deriveWheelchairStatus({
        lifecycle: 'retired',
        condition: 'in_repair',
        hasActiveAssignment: true,
      }),
    ).toBe('retired');
  });

  it('gives repair priority over assignment', () => {
    expect(
      deriveWheelchairStatus({
        lifecycle: 'active',
        condition: 'in_repair',
        hasActiveAssignment: true,
      }),
    ).toBe('in_repair');
    expect(
      deriveWheelchairStatus({
        lifecycle: 'active',
        condition: 'in_repair',
        hasActiveAssignment: false,
      }),
    ).toBe('in_repair');
  });
});

describe('isAssignable', () => {
  it('blocks in-repair, retired and already-assigned chairs', () => {
    expect(isAssignable({ lifecycle: 'active', condition: 'ready', hasActiveAssignment: false })).toBe(true);
    expect(isAssignable({ lifecycle: 'active', condition: 'in_repair', hasActiveAssignment: false })).toBe(false);
    expect(isAssignable({ lifecycle: 'retired', condition: 'ready', hasActiveAssignment: false })).toBe(false);
    expect(isAssignable({ lifecycle: 'active', condition: 'ready', hasActiveAssignment: true })).toBe(false);
  });
});

describe('ageInYears', () => {
  const now = new Date('2026-11-23T12:00:00Z');

  it('counts whole years only', () => {
    expect(ageInYears('2020-11-23', now)).toBe(6);
    expect(ageInYears('2020-11-24', now)).toBe(5);
    expect(ageInYears('2026-01-01', now)).toBe(0);
  });

  it('returns 0 for future dates', () => {
    expect(ageInYears('2027-05-01', now)).toBe(0);
  });

  it('throws on an invalid date', () => {
    expect(() => ageInYears('not-a-date', now)).toThrow();
  });
});

describe('formatAssetCode', () => {
  it('the WC- prefix and the number without leading zeros', () => {
    expect(formatAssetCode(124)).toBe('WC-124');
    expect(formatAssetCode(1)).toBe('WC-1');
    expect(ASSET_CODE_PATTERN.test(formatAssetCode(1))).toBe(true);
    expect(ASSET_CODE_PATTERN.test('WC-000001')).toBe(false);
  });

  it('rejects non-positive numbers', () => {
    expect(() => formatAssetCode(0)).toThrow();
    expect(() => formatAssetCode(1.5)).toThrow();
  });
});

describe('parseChairCodeQuery', () => {
  it('reads the chair number regardless of zeros or prefix', () => {
    for (const q of ['5', '0005', '000005', 'WC-5', 'wc-000005', 'WC5', ' wc 05 ']) {
      expect(parseChairCodeQuery(q)).toBe(5);
    }
    expect(parseChairCodeQuery('124')).toBe(124);
  });

  it('returns null for free text', () => {
    for (const q of ['', 'קומפורט', 'DEMO-SN-10037', 'WC-', '0', '5a']) {
      expect(parseChairCodeQuery(q)).toBeNull();
    }
  });
});

describe('chairCodeContainsNumber', () => {
  it('matches chair numbers that contain the digits, ignoring leading zeros', () => {
    for (const code of ['WC-5', 'WC-15', 'WC-50', 'WC-125']) {
      expect(chairCodeContainsNumber(code, 5)).toBe(true);
    }
    expect(chairCodeContainsNumber('WC-12', 5)).toBe(false);
    expect(chairCodeContainsNumber('WC-7', 10)).toBe(false);
    expect(chairCodeContainsNumber('WC-100', 10)).toBe(true);
  });
});

describe('deriveChairLocationId', () => {
  it("puts an assigned chair in the patient's department, even while in repair", () => {
    expect(
      deriveChairLocationId({ lifecycle: 'active', assignedDepartmentLocationId: 'loc-sapir', storageLocationId: null }),
    ).toBe('loc-sapir');
  });

  it('puts an unassigned chair in its storage room', () => {
    expect(
      deriveChairLocationId({ lifecycle: 'active', assignedDepartmentLocationId: null, storageLocationId: 'loc-store-physio' }),
    ).toBe('loc-store-physio');
  });

  it('gives a retired chair no location', () => {
    expect(
      deriveChairLocationId({ lifecycle: 'retired', assignedDepartmentLocationId: null, storageLocationId: 'loc-store-physio' }),
    ).toBeNull();
  });
});

describe('seat sizes', () => {
  it('formats width X depth', () => {
    expect(formatSeatSize({ widthCm: 45, depthCm: 40 })).toBe('45X40');
  });

  it('orders by width, then depth', () => {
    const sizes = [
      { widthCm: 55, depthCm: 40 },
      { widthCm: 45, depthCm: 45 },
      { widthCm: 40, depthCm: 40 },
      { widthCm: 51, depthCm: 40 },
      { widthCm: 45, depthCm: 40 },
    ];
    expect([...sizes].sort(compareSeatSizes).map(formatSeatSize)).toEqual(['40X40', '45X40', '45X45', '51X40', '55X40']);
  });
});
