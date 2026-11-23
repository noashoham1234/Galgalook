import { describe, expect, it } from 'vitest';
import { createMockApi } from './mockApi.ts';
import { NotFoundError } from './types.ts';

const now = () => new Date('2026-11-23T12:00:00Z');
const makeApi = () => createMockApi({ delayMs: 0, now });

describe('mock API – wheelchair list', () => {
  it('returns paginated results with a stable total', async () => {
    const api = makeApi();
    const page1 = await api.listWheelchairs({ pageSize: 10 });
    const page2 = await api.listWheelchairs({ pageSize: 10, page: 2 });
    expect(page1.total).toBe(42);
    expect(page1.items).toHaveLength(10);
    expect(page2.items[0]?.assetCode).not.toBe(page1.items[0]?.assetCode);
  });

  it('has unique asset codes', async () => {
    const { items } = await makeApi().listWheelchairs({ pageSize: 1000 });
    expect(new Set(items.map((i) => i.assetCode)).size).toBe(items.length);
  });

  it('number search returns every chair whose number contains the digits, exact match first', async () => {
    const api = makeApi();
    for (const q of ['5', '0005', 'WC-5', 'wc-000005', 'WC5']) {
      const { items } = await api.listWheelchairs({ q, pageSize: 1000 });
      expect(items.map((i) => i.assetCode)).toEqual(['WC-000005', 'WC-000015', 'WC-000025', 'WC-000035']);
    }
  });

  it('keeps the exact match first even when sorting the other way', async () => {
    const { items } = await makeApi().listWheelchairs({ q: '7', sortBy: 'assetCode', sortDir: 'desc', pageSize: 1000 });
    expect(items.map((i) => i.assetCode)).toEqual(['WC-000007', 'WC-000037', 'WC-000027', 'WC-000017']);
  });

  it('applies the selected sort to the non-exact matches', async () => {
    const { items } = await makeApi().listWheelchairs({ q: '1', sortBy: 'seatWidthCm', sortDir: 'desc', pageSize: 1000 });
    expect(items[0]!.assetCode).toBe('WC-000001');
    const rest = items.slice(1).map((i) => i.seatWidthCm);
    expect(rest).toEqual([...rest].sort((a, b) => b - a));
    expect(items.length).toBeGreaterThan(10);
  });

  it('still finds partial text (model name)', async () => {
    const { items } = await makeApi().listWheelchairs({ q: 'קומפורט', pageSize: 1000 });
    expect(items.length).toBeGreaterThan(1);
    expect(items.every((i) => i.modelName.includes('קומפורט'))).toBe(true);
  });

  it('filters by status', async () => {
    const { items } = await makeApi().listWheelchairs({ statuses: ['in_repair'], pageSize: 1000 });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.status === 'in_repair')).toBe(true);
  });

  it('filters by seat width range (inclusive)', async () => {
    const { items } = await makeApi().listWheelchairs({ seatWidthMin: 42, seatWidthMax: 46, pageSize: 1000 });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.seatWidthCm >= 42 && i.seatWidthCm <= 46)).toBe(true);
  });

  it('requires every selected accessory', async () => {
    const api = makeApi();
    const both = await api.listWheelchairs({ accessoryIds: ['acc-cushion', 'acc-belt'], pageSize: 1000 });
    const one = await api.listWheelchairs({ accessoryIds: ['acc-cushion'], pageSize: 1000 });
    expect(both.total).toBeLessThanOrEqual(one.total);
  });

  it('sorts descending by seat width', async () => {
    const { items } = await makeApi().listWheelchairs({ sortBy: 'seatWidthCm', sortDir: 'desc', pageSize: 1000 });
    const widths = items.map((i) => i.seatWidthCm);
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
  });
});

describe('mock API – data integrity', () => {
  it('never shows a non-ready or retired chair as assigned', async () => {
    const api = makeApi();
    const { items } = await api.listWheelchairs({ statuses: ['assigned'], pageSize: 1000 });
    for (const item of items) {
      const detail = await api.getWheelchair(item.id);
      expect(detail.wheelchair.condition).toBe('ready');
      expect(detail.wheelchair.lifecycle).toBe('active');
      expect(detail.currentAssignment).not.toBeNull();
    }
  });

  it('dashboard status counts add up and "operational" = available + assigned', async () => {
    const api = makeApi();
    const dash = await api.getDashboard();
    const sum = Object.values(dash.byStatus).reduce((a, b) => a + b, 0);
    expect(sum).toBe(42);
    expect(dash.totalOperational).toBe(dash.byStatus.available + dash.byStatus.assigned);
    expect(dash.totalOperational).toBe(42 - dash.byStatus.retired - dash.byStatus.in_repair);
  });

  it('demo data only uses the four final statuses', async () => {
    const { items } = await makeApi().listWheelchairs({ pageSize: 1000 });
    const statuses = new Set(items.map((i) => i.status));
    expect([...statuses].sort()).toEqual(['assigned', 'available', 'in_repair', 'retired']);
  });

  it('throws NotFoundError for an unknown id', async () => {
    await expect(makeApi().getWheelchair('missing')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('mock API – create and update', () => {
  const values = {
    modelId: 'model-1',
    categoryId: 'cat-manual',
    seatWidthCm: 45,
    seatDepthCm: 42,
    footrestType: 'swing_away',
    armrestType: 'removable',
    acquisitionDate: '2025-01-10',
    serialNumber: null,
    accessoryIds: [],
    notes: null,
    condition: 'ready',
    lastReportedLocationId: 'loc-store-main',
  } as const;

  it('creates a chair with the next asset code and a receiving event', async () => {
    const api = makeApi();
    const created = await api.createWheelchair({ ...values, accessoryIds: [] });
    expect(created.assetCode).toBe('WC-000043');
    const detail = await api.getWheelchair(created.id);
    expect(detail.status).toBe('available');
    expect(detail.locationHistory).toHaveLength(1);
  });

  it('records a location event when the location changes', async () => {
    const api = makeApi();
    const created = await api.createWheelchair({ ...values, accessoryIds: [] });
    await api.updateWheelchair(created.id, { ...values, accessoryIds: [], lastReportedLocationId: 'loc-dep-a' });
    const detail = await api.getWheelchair(created.id);
    expect(detail.lastReportedLocation?.id).toBe('loc-dep-a');
    expect(detail.locationHistory).toHaveLength(2);
    expect(detail.wheelchair.assetCode).toBe(created.assetCode);
  });
});
