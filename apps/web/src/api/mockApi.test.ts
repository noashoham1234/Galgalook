import { compareSeatSizes, type WheelchairFormValues } from '@galgalook/shared';
import { describe, expect, it } from 'vitest';
import { INITIAL_DEPARTMENTS } from '@galgalook/shared';
import { chairTitle } from '../lib/chairTitle.ts';
import { createMockApi, MockValidationError } from './mockApi.ts';
import { NotFoundError, type WheelchairListItem } from './types.ts';

const makeApi = () => createMockApi({ delayMs: 0 });
const all = async (query = {}) => (await makeApi().listWheelchairs({ ...query, pageSize: 1000 })).items;

describe('mock data – catalogs', () => {
  it('has the 10 departments, each also a location, plus exactly 3 storage rooms', async () => {
    const catalogs = await makeApi().getCatalogs();
    expect(catalogs.departments.map((d) => d.name)).toEqual(INITIAL_DEPARTMENTS.map((d) => d.name));
    expect(catalogs.departments.map((d) => d.name)).toContain('אחלמה');
    const departmentLocations = catalogs.locations.filter((l) => l.type === 'department');
    expect(departmentLocations.map((l) => l.departmentId).sort()).toEqual(catalogs.departments.map((d) => d.id).sort());
    expect(catalogs.locations.filter((l) => l.type === 'storage').map((l) => l.name)).toEqual([
      'מחסן פיזיותרפיה',
      'מחסן מבואה',
      'מחסן קומת כניסה',
    ]);
    expect(catalogs.locations).toHaveLength(13);
  });

  it('has the seven models in order, and seat sizes from small to large', async () => {
    const catalogs = await makeApi().getCatalogs();
    expect(catalogs.models.map((m) => m.name)).toEqual([
      'ריקליינר',
      'כס״ג רגיל',
      'TIS',
      'כורסא גריאטרית מרופדת',
      'כורסת דיאליזה',
      'כיסא ממונע',
      'כיסא קל משקל',
    ]);
    expect(catalogs.seatSizes.map((s) => `${s.widthCm}X${s.depthCm}`)).toEqual(['40X40', '45X40', '45X45', '51X40', '55X40', '60X45']);
  });
});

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
    const items = await all();
    expect(new Set(items.map((i) => i.assetCode)).size).toBe(items.length);
  });

  it('number search returns every chair whose number contains the digits, exact match first', async () => {
    const api = makeApi();
    for (const q of ['5', '0005', 'WC-5', 'wc-000005', 'WC5']) {
      const { items } = await api.listWheelchairs({ q, pageSize: 1000 });
      expect(items.map((i) => i.assetCode)).toEqual(['WC-5', 'WC-15', 'WC-25', 'WC-35']);
    }
  });

  it('keeps the exact match first even when sorting the other way', async () => {
    const items = await all({ q: '7', sortBy: 'assetCode', sortDir: 'desc' });
    expect(items.map((i) => i.assetCode)).toEqual(['WC-7', 'WC-37', 'WC-27', 'WC-17']);
  });

  it('sorts by seat size (width, then depth) in both directions', async () => {
    const sizeOf = (item: WheelchairListItem) => {
      const [w, d] = item.seatSizeLabel.split('X').map(Number);
      return { widthCm: w!, depthCm: d! };
    };
    const asc = (await all({ sortBy: 'seatSize' })).map(sizeOf);
    expect(asc).toEqual([...asc].sort(compareSeatSizes));
    const desc = (await all({ sortBy: 'seatSize', sortDir: 'desc' })).map(sizeOf);
    expect(desc).toEqual([...desc].sort((a, b) => compareSeatSizes(b, a)));
    // Demo chairs use the first five sizes (60X45 was added later, 2026-12-07).
    expect(new Set(asc.map((s) => `${s.widthCm}X${s.depthCm}`)).size).toBe(5);
  });

  it('finds partial text in the model name', async () => {
    const items = await all({ q: 'כורסא' });
    expect(items.length).toBeGreaterThan(1);
    expect(items.every((i) => i.modelName.includes('כורסא'))).toBe(true);
  });

  it('filters by status, model and any of several seat sizes', async () => {
    expect((await all({ statuses: ['in_repair'] })).every((i) => i.status === 'in_repair')).toBe(true);
    const tis = await all({ modelId: 'model-tis' });
    expect(tis.length).toBeGreaterThan(0);
    expect(tis.every((i) => i.modelName === 'TIS')).toBe(true);
    const sizes = await all({ seatSizeIds: ['size-45x40', 'size-45x45'] });
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.every((i) => ['45X40', '45X45'].includes(i.seatSizeLabel))).toBe(true);
  });

  it('location filter: a department lists the chairs of its patients (also in repair)', async () => {
    const everything = await all();
    for (const { key: slug, name } of INITIAL_DEPARTMENTS) {
      const items = await all({ locationId: `loc-${slug}` });
      expect(items.every((i) => i.patient?.departmentName === name)).toBe(true);
      expect(items).toHaveLength(everything.filter((i) => i.patient?.departmentName === name).length);
    }
  });

  it('location filter: a storage room lists only unassigned, non-retired chairs kept there', async () => {
    const items = await all({ locationId: 'loc-store-physio' });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.patient === null && i.lifecycle === 'active' && i.location?.id === 'loc-store-physio')).toBe(true);
  });
});

describe('mock API – derived location, status and titles', () => {
  it('contains every state combination', async () => {
    const items = await all();
    const has = (fn: (i: WheelchairListItem) => boolean) => expect(items.some(fn)).toBe(true);
    has((i) => i.patient !== null && i.condition === 'ready');
    has((i) => i.patient !== null && i.condition === 'in_repair');
    has((i) => i.patient === null && i.lifecycle === 'active' && i.condition === 'ready');
    has((i) => i.patient === null && i.lifecycle === 'active' && i.condition === 'in_repair');
    has((i) => i.lifecycle === 'retired');
  });

  it("puts an assigned chair in its patient's department and an unassigned one in a storage room", async () => {
    for (const item of await all()) {
      if (item.lifecycle === 'retired') {
        expect(item.location).toBeNull();
        expect(item.patient).toBeNull();
      } else if (item.patient) {
        expect(item.location).toMatchObject({ type: 'department', name: item.patient.departmentName });
      } else {
        expect(item.location?.type).toBe('storage');
      }
    }
  });

  it('shows an assigned chair in repair as "בתיקון" while keeping its patient', async () => {
    const item = (await all()).find((i) => i.patient && i.condition === 'in_repair')!;
    expect(item.status).toBe('in_repair');
    expect(chairTitle(item)).toBe(`${item.assetCode} – ${item.patient!.displayName} – ${item.patient!.departmentName}`);
    const detail = await makeApi().getWheelchair(item.id);
    expect(detail.currentAssignment).not.toBeNull();
    expect(detail.wheelchair.storageLocationId).toBeNull();
  });

  it('builds the five title forms from list data', async () => {
    const items = await all();
    const free = items.find((i) => i.status === 'available')!;
    expect(chairTitle(free)).toBe(`${free.assetCode} – פנוי – ${free.location!.name}`);
    const retired = items.find((i) => i.status === 'retired')!;
    expect(chairTitle(retired)).toBe(`${retired.assetCode} – הוצא משימוש`);
  });

  it('dashboard: status counts add up, operational = available + assigned, places count every non-retired chair once', async () => {
    const api = makeApi();
    const dash = await api.getDashboard();
    expect(Object.values(dash.byStatus).reduce((a, b) => a + b, 0)).toBe(42);
    expect(dash.totalOperational).toBe(dash.byStatus.available + dash.byStatus.assigned);
    expect(dash.byDepartment).toHaveLength(10);
    expect(dash.byStorage).toHaveLength(3);
    const placed = [...dash.byDepartment, ...dash.byStorage].reduce((sum, l) => sum + l.chairs, 0);
    expect(placed).toBe(42 - dash.byStatus.retired);
    const items = await all();
    expect(dash.inRepairAssigned).toBe(items.filter((i) => i.status === 'in_repair' && i.patient).length);
    expect(dash.inRepairAssigned).toBeGreaterThan(0);
  });

  it('throws NotFoundError for an unknown id', async () => {
    await expect(makeApi().getWheelchair('missing')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('mock API – create and update', () => {
  const values: WheelchairFormValues = {
    modelId: 'model-tis',
    seatSizeId: 'size-45x40',
    condition: 'ready',
    storageLocationId: 'loc-store-physio',
    manufacturer: null,
    serialNumber: null,
    acquisitionDate: null,
    footrestType: null,
    armrestType: null,
    accessoryIds: [],
    ownership: 'institution',
    ownerPatientId: null,
    notes: null,
  };

  it('creates an available chair in the chosen storage room, with a receiving event', async () => {
    const api = makeApi();
    const created = await api.createWheelchair(values);
    expect(created.assetCode).toBe('WC-43');
    const detail = await api.getWheelchair(created.id);
    expect(detail.status).toBe('available');
    expect(detail.location?.name).toBe('מחסן פיזיותרפיה');
    expect(detail.locationHistory.map((e) => e.reason)).toEqual(['קליטה למלאי']);
  });

  it('refuses a new chair without a storage room, or placed in a department', async () => {
    const api = makeApi();
    await expect(api.createWheelchair({ ...values, storageLocationId: null })).rejects.toBeInstanceOf(MockValidationError);
    await expect(api.createWheelchair({ ...values, storageLocationId: 'loc-sapir' })).rejects.toBeInstanceOf(MockValidationError);
  });

  it('records a move between storage rooms', async () => {
    const api = makeApi();
    const created = await api.createWheelchair(values);
    await api.updateWheelchair(created.id, { ...values, storageLocationId: 'loc-store-lobby' });
    const detail = await api.getWheelchair(created.id);
    expect(detail.location?.name).toBe('מחסן מבואה');
    expect(detail.locationHistory).toHaveLength(2);
    expect(detail.locationHistory.find((e) => e.reason === 'העברה בין מחסנים')).toMatchObject({
      fromLocationName: 'מחסן פיזיותרפיה',
      toLocationName: 'מחסן מבואה',
    });
  });

  it('repair on an assigned chair keeps the assignment and never sets a storage room', async () => {
    const api = makeApi();
    const assigned = (await all()).find((i) => i.status === 'assigned')!;
    const before = await api.getWheelchair(assigned.id);
    const w = before.wheelchair;
    await api.updateWheelchair(w.id, { ...values, modelId: w.modelId, seatSizeId: w.seatSizeId, condition: 'in_repair', storageLocationId: 'loc-store-lobby' });
    const after = await api.getWheelchair(w.id);
    expect(after.status).toBe('in_repair');
    expect(after.currentAssignment?.id).toBe(before.currentAssignment?.id);
    expect(after.wheelchair.storageLocationId).toBeNull();
    expect(after.location).toEqual(before.location);
  });
});

describe('mock API – QR labels (Phase 3)', () => {
  it('gives every chair its own token, finds the chair by it, and a replaced token stops working', async () => {
    const api = makeApi();
    const [first, second] = (await api.listWheelchairs({ pageSize: 2 })).items;
    const a = await api.getWheelchair(first!.id);
    const b = await api.getWheelchair(second!.id);
    expect(a.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a.qrToken).not.toBe(b.qrToken);
    expect((await api.getWheelchair(first!.id)).qrToken).toBe(a.qrToken);
    expect(await api.findWheelchairByQrToken(a.qrToken)).toEqual({ id: first!.id });

    const { qrToken } = await api.rotateWheelchairQr(first!.id);
    expect(qrToken).not.toBe(a.qrToken);
    await expect(api.findWheelchairByQrToken(a.qrToken)).rejects.toBeInstanceOf(NotFoundError);
    expect(await api.findWheelchairByQrToken(qrToken)).toEqual({ id: first!.id });
  });
});
