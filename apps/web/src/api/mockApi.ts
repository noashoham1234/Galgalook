import {
  chairCodeContainsNumber,
  DEFAULT_PAGE_SIZE,
  compareSeatSizes,
  deriveChairLocationId,
  deriveWheelchairStatus,
  formatAssetCode,
  formatPatientName,
  formatSeatSize,
  OPERATIONAL_STATUSES,
  QR_NOT_FOUND_MESSAGE,
  RETIRE_ASSIGNED_MESSAGE,
  parseChairCodeQuery,
  WHEELCHAIR_STATUSES,
  type Assignment,
  type Paginated,
  type Wheelchair,
  type WheelchairFormValues,
  type WheelchairQuery,
  type WheelchairStatus,
} from '@galgalook/shared';
import { createMockDb, DEMO_ACTOR, departmentLocationId, MOVE_REASONS, type MockDb } from '../mocks/data.ts';
import {
  NotFoundError,
  type AssignmentView,
  type DashboardSummary,
  type GalgaLookApi,
  type LocationEventView,
  type WheelchairDetail,
  type WheelchairListItem,
} from './types.ts';

/** 16 random bytes as URL-safe base64 (22 characters) – the server format. */
function newMockQrToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export interface MockApiOptions {
  /** Simulated network latency so loading states are visible. */
  delayMs?: number;
  db?: MockDb;
}


/** Validation the real API also performs (Phase 2), with Hebrew messages for the UI. */
export class MockValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MockValidationError';
  }
}

/**
 * In-browser implementation of the API used until the screens move to the
 * real server (Phase 2e). Data lives in memory only: a refresh resets everything.
 */
export function createMockApi(options: MockApiOptions = {}): GalgaLookApi {
  const delayMs = options.delayMs ?? 300;
  const db = options.db ?? createMockDb();

  const wait = <T>(value: T): Promise<T> =>
    delayMs > 0
      ? new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), delayMs))
      : Promise.resolve(structuredClone(value));

  const byId = <T extends { id: string }>(items: T[], id: string | null | undefined) =>
    id ? items.find((x) => x.id === id) ?? null : null;

  // QR label tokens (Phase 3): random per chair, created on first use, like the server.
  const qrTokens = new Map<string, string>();
  const qrTokenOf = (wheelchairId: string) => {
    if (!qrTokens.has(wheelchairId)) qrTokens.set(wheelchairId, newMockQrToken());
    return qrTokens.get(wheelchairId)!;
  };

  const activeAssignmentFor = (wheelchairId: string): Assignment | null =>
    db.assignments.find((a) => a.wheelchairId === wheelchairId && a.endedAt === null) ?? null;

  const statusOf = (w: Wheelchair): WheelchairStatus =>
    deriveWheelchairStatus({
      lifecycle: w.lifecycle,
      condition: w.condition,
      hasActiveAssignment: activeAssignmentFor(w.id) !== null,
    });

  /** Derived location: patient's department when assigned, else storage; none when retired. */
  const locationIdOf = (w: Wheelchair): string | null => {
    const assignment = activeAssignmentFor(w.id);
    const patient = byId(db.patients, assignment?.patientId);
    return deriveChairLocationId({
      lifecycle: w.lifecycle,
      assignedDepartmentLocationId: patient ? departmentLocationId(patient.departmentId) : null,
      storageLocationId: w.storageLocationId,
    });
  };

  const assertStorage = (locationId: string | null) => {
    const location = byId(db.locations, locationId);
    if (!location || location.type !== 'storage') throw new MockValidationError('יש לבחור מחסן');
  };

  const toListItem = (w: Wheelchair): WheelchairListItem => {
    const assignment = activeAssignmentFor(w.id);
    const patient = byId(db.patients, assignment?.patientId);
    const location = byId(db.locations, locationIdOf(w));
    const size = byId(db.seatSizes, w.seatSizeId);
    return {
      id: w.id,
      assetCode: w.assetCode,
      ownership: w.ownership,
      status: statusOf(w),
      lifecycle: w.lifecycle,
      condition: w.condition,
      modelName: byId(db.models, w.modelId)?.name ?? '—',
      seatSizeLabel: size ? formatSeatSize(size) : '—',
      patient: patient
        ? { id: patient.id, displayName: formatPatientName(patient), departmentName: byId(db.departments, patient.departmentId)?.name ?? '—', active: patient.active }
        : null,
      location: location ? { id: location.id, name: location.name, type: location.type } : null,
    };
  };

  const toEventView = (e: MockDb['locationEvents'][number]): LocationEventView => ({
    id: e.id,
    wheelchairId: e.wheelchairId,
    assetCode: byId(db.wheelchairs, e.wheelchairId)?.assetCode ?? '—',
    fromLocationName: byId(db.locations, e.fromLocationId)?.name ?? null,
    toLocationName: byId(db.locations, e.toLocationId)?.name ?? '—',
    at: e.at,
    actor: e.actor,
    reason: e.reason,
    modelName: byId(db.models, byId(db.wheelchairs, e.wheelchairId)?.modelId)?.name ?? null,
    seatSizeLabel: null,
    fromPatientName: null,
    toPatientName: null,
  });

  const toAssignmentView = (a: Assignment): AssignmentView => {
    const patient = byId(db.patients, a.patientId);
    return {
      id: a.id,
      patientId: a.patientId,
      patientDisplayName: patient ? formatPatientName(patient) : '—',
      patientDepartmentName: byId(db.departments, patient?.departmentId)?.name ?? '—',
      patientLeft: patient ? !patient.active : false,
      startedAt: a.startedAt,
      endedAt: a.endedAt,
      assignedBy: a.assignedBy,
      endedBy: a.endedAt ? a.assignedBy : null,
      startNote: null,
      endNote: null,
      endCondition: null,
    };
  };

  const recordMove = (wheelchairId: string, from: string | null, to: string, reason: string, at: string) => {
    db.locationEvents.push({
      id: `evt-local-${db.locationEvents.length + 1}`,
      wheelchairId,
      fromLocationId: from,
      toLocationId: to,
      at,
      actor: DEMO_ACTOR,
      reason,
    });
  };

  return {
    async getCatalogs() {
      return wait({
        models: [...db.models].sort((a, b) => a.sortOrder - b.sortOrder),
        seatSizes: [...db.seatSizes].sort(compareSeatSizes),
        accessories: db.accessories,
        departments: db.departments,
        locations: db.locations,
      });
    },

    async listWheelchairs(query: WheelchairQuery): Promise<Paginated<WheelchairListItem>> {
      const q = query.q?.trim().toLowerCase();
      let chairs = [...db.wheelchairs];

      // "5", "0005", "WC-5" -> every chair whose number contains 5 (5, 15, 50...),
      // ignoring leading zeros; the exact match (WC-5) is moved to the top below.
      const codeNumber = q ? parseChairCodeQuery(q) : null;
      const exactCode = codeNumber !== null ? formatAssetCode(codeNumber) : null;
      if (q && codeNumber !== null) {
        chairs = chairs.filter(
          (w) => chairCodeContainsNumber(w.assetCode, codeNumber) || w.serialNumber?.toLowerCase() === q,
        );
      } else if (q) {
        chairs = chairs.filter((w) =>
          [w.assetCode, w.serialNumber ?? '', byId(db.models, w.modelId)?.name ?? '', w.manufacturer ?? ''].some(
            (field) => field.toLowerCase().includes(q),
          ),
        );
      }
      if (query.statuses?.length) chairs = chairs.filter((w) => query.statuses!.includes(statusOf(w)));
      // The chair list hides retired chairs – except the exact code match.
      if (query.hideRetired) chairs = chairs.filter((w) => w.lifecycle !== 'retired' || w.assetCode === exactCode);
      if (query.modelId) chairs = chairs.filter((w) => w.modelId === query.modelId);
      if (query.seatSizeIds?.length) chairs = chairs.filter((w) => query.seatSizeIds!.includes(w.seatSizeId));
      // Department -> chairs of its patients; storage -> unassigned chairs kept there.
      if (query.locationId) chairs = chairs.filter((w) => locationIdOf(w) === query.locationId);
      if (query.privateOnly) chairs = chairs.filter((w) => w.ownership === 'private');
      if (query.patientLeft) {
        chairs = chairs.filter((w) => {
          const assignment = activeAssignmentFor(w.id);
          return assignment !== null && byId(db.patients, assignment.patientId)?.active === false;
        });
      }

      const sizeOf = (w: Wheelchair) => byId(db.seatSizes, w.seatSizeId) ?? { widthCm: 0, depthCm: 0 };
      const dir = query.sortDir === 'desc' ? -1 : 1;
      // Chair codes have no leading zeros (WC-2 < WC-10): compare the numbers.
      const num = (w: Wheelchair) => Number(w.assetCode.replace(/\D/g, ''));
      chairs.sort((a, b) => {
        const primary = query.sortBy === 'seatSize' ? compareSeatSizes(sizeOf(a), sizeOf(b)) : num(a) - num(b);
        return primary * dir || num(a) - num(b);
      });
      if (exactCode) {
        const exactIndex = chairs.findIndex((w) => w.assetCode === exactCode);
        if (exactIndex > 0) chairs.unshift(...chairs.splice(exactIndex, 1));
      }

      const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
      const total = chairs.length;
      const lastPage = Math.max(1, Math.ceil(total / pageSize));
      const page = Math.min(Math.max(1, query.page ?? 1), lastPage);
      const start = (page - 1) * pageSize;
      return wait({ items: chairs.slice(start, start + pageSize).map(toListItem), total, page, pageSize });
    },

    async getWheelchair(id: string): Promise<WheelchairDetail> {
      const w = byId(db.wheelchairs, id);
      if (!w) {
        await wait(null);
        throw new NotFoundError(`Wheelchair ${id} not found`);
      }
      const active = activeAssignmentFor(w.id);
      return wait({
        wheelchair: w,
        status: statusOf(w),
        model: byId(db.models, w.modelId),
        seatSize: byId(db.seatSizes, w.seatSizeId),
        accessories: db.accessories.filter((a) => w.accessoryIds.includes(a.id)),
        location: byId(db.locations, locationIdOf(w)),
        currentAssignment: active ? toAssignmentView(active) : null,
        repairs: [],
        assignmentHistory: db.assignments
          .filter((a) => a.wheelchairId === w.id)
          .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
          .map(toAssignmentView),
        qrToken: qrTokenOf(w.id),
        locationHistory: db.locationEvents
          .filter((e) => e.wheelchairId === w.id)
          .sort((a, b) => b.at.localeCompare(a.at))
          .map(toEventView),
      });
    },

    async createWheelchair(values: WheelchairFormValues) {
      // A new chair is never assigned, so it must be placed in a storage room.
      assertStorage(values.storageLocationId);
      const timestamp = new Date().toISOString();
      const w: Wheelchair = {
        id: crypto.randomUUID(),
        assetCode: formatAssetCode(db.nextAssetSequence++),
        ...values,
        accessoryIds: values.accessoryIds ?? [],
        lifecycle: 'active',
        retiredAt: null,
        retirementReason: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      recordMove(w.id, null, values.storageLocationId!, MOVE_REASONS.received, timestamp);
      db.wheelchairs.push(w);
      return wait(w);
    },

    async updateWheelchair(id: string, values: WheelchairFormValues) {
      const index = db.wheelchairs.findIndex((x) => x.id === id);
      const current = db.wheelchairs[index];
      if (!current) throw new NotFoundError(`Wheelchair ${id} not found`);
      const timestamp = new Date().toISOString();
      const assigned = activeAssignmentFor(id) !== null;

      // Assigned: the location is the patient's department – never a storage room.
      // Unassigned: a storage room is required; changing it is a recorded move.
      let storageLocationId: string | null = null;
      if (!assigned) {
        assertStorage(values.storageLocationId);
        storageLocationId = values.storageLocationId;
        if (current.storageLocationId && storageLocationId !== current.storageLocationId) {
          recordMove(id, current.storageLocationId, storageLocationId!, MOVE_REASONS.storageMove, timestamp);
        }
      }
      const updated: Wheelchair = { ...current, ...values, storageLocationId, updatedAt: timestamp };
      db.wheelchairs[index] = updated;
      return wait(updated);
    },

    async retireWheelchair(id: string, reason: string) {
      const index = db.wheelchairs.findIndex((x) => x.id === id);
      const current = db.wheelchairs[index];
      if (!current) throw new NotFoundError();
      if (activeAssignmentFor(id)) throw new MockValidationError(RETIRE_ASSIGNED_MESSAGE);
      const timestamp = new Date().toISOString();
      const updated: Wheelchair = { ...current, lifecycle: 'retired', retiredAt: timestamp, retirementReason: reason, updatedAt: timestamp };
      db.wheelchairs[index] = updated;
      return wait(updated);
    },

    async getDashboard(): Promise<DashboardSummary> {
      const byStatus = Object.fromEntries(WHEELCHAIR_STATUSES.map((s) => [s, 0])) as Record<WheelchairStatus, number>;
      let inRepairAssigned = 0;
      let leftPatientChairs = 0;
      const perLocation = new Map<string, number>();
      const perLocationModel = new Map<string, Record<string, number>>();
      for (const w of db.wheelchairs) {
        const status = statusOf(w);
        byStatus[status]++;
        const assignment = activeAssignmentFor(w.id);
        if (status === 'in_repair' && assignment) inRepairAssigned++;
        if (assignment && byId(db.patients, assignment.patientId)?.active === false) leftPatientChairs++;
        const locationId = locationIdOf(w);
        if (locationId) {
          perLocation.set(locationId, (perLocation.get(locationId) ?? 0) + 1);
          const byModel = perLocationModel.get(locationId) ?? {};
          byModel[w.modelId] = (byModel[w.modelId] ?? 0) + 1;
          perLocationModel.set(locationId, byModel);
        }
      }

      const countsFor = (type: 'department' | 'storage') =>
        db.locations
          .filter((l) => l.type === type)
          .map((l) => ({ locationId: l.id, name: l.name, color: l.color, chairs: perLocation.get(l.id) ?? 0, byModel: perLocationModel.get(l.id) ?? {} }));

      const recentMoves = [...db.locationEvents]
        .filter((e) => e.fromLocationId !== null)
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 6)
        .map(toEventView);

      const totalOperational = OPERATIONAL_STATUSES.reduce((sum, s) => sum + byStatus[s], 0);
      return wait({
        totalOperational,
        byStatus,
        inRepairAssigned,
        leftPatientChairs,
        models: [...db.models].sort((a, b) => a.sortOrder - b.sortOrder).map((m) => ({ id: m.id, name: m.name })),
        byDepartment: countsFor('department'),
        byStorage: countsFor('storage'),
        recentMoves,
        openRequests: 0,
        urgentRequests: 0,
        privateChairs: 0,
        // The demo has no repair records, waiting patients or private chairs.
        repairs: { averageDays: null, overdue: 0, oldest: null },
        waitingByDepartment: [],
        seatSizes: [...db.seatSizes].sort(compareSeatSizes).map((z) => ({ id: z.id, label: formatSeatSize(z) })),
        freeStock: [...db.wheelchairs
          .filter((w) => statusOf(w) === 'available')
          .reduce((m, w) => {
            const key = `${w.modelId}:${w.seatSizeId}`;
            const cell = m.get(key) ?? { modelId: w.modelId, seatSizeId: w.seatSizeId, count: 0 };
            cell.count++;
            return m.set(key, cell);
          }, new Map<string, { modelId: string; seatSizeId: string; count: number }>())
          .values()],
      });
    },

    async findWheelchairByQrToken(token: string) {
      const id = [...qrTokens].find(([, t]) => t === token)?.[0];
      await wait(null);
      if (!id) throw new NotFoundError(QR_NOT_FOUND_MESSAGE);
      return { id };
    },

    async getQrLabels(ids: string[]) {
      const wanted = new Set(ids);
      return wait(
        db.wheelchairs
          .filter((w) => wanted.has(w.id))
          .sort((a, b) => a.assetCode.localeCompare(b.assetCode))
          .map((w) => ({ id: w.id, assetCode: w.assetCode, qrToken: qrTokenOf(w.id) })),
      );
    },

    async rotateWheelchairQr(id: string) {
      if (!byId(db.wheelchairs, id)) throw new NotFoundError();
      const qrToken = newMockQrToken();
      qrTokens.set(id, qrToken);
      return wait({ qrToken });
    },
  };
}
