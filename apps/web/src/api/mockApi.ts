import {
  ageInYears,
  deriveWheelchairStatus,
  formatAssetCode,
  OPERATIONAL_STATUSES,
  chairCodeContainsNumber,
  parseChairCodeQuery,
  WHEELCHAIR_STATUSES,
  type Paginated,
  type Wheelchair,
  type WheelchairFormValues,
  type WheelchairQuery,
  type WheelchairStatus,
} from '@galgalook/shared';
import { createMockDb, DEMO_ACTOR, MOCK_REFERENCE_DATE, type MockDb } from '../mocks/data.ts';
import {
  NotFoundError,
  type AssignmentView,
  type DashboardSummary,
  type GalgaLookApi,
  type LocationEventView,
  type WheelchairDetail,
  type WheelchairListItem,
} from './types.ts';

export interface MockApiOptions {
  /** Simulated network latency so loading states are visible. */
  delayMs?: number;
  /** "Today" used for age calculations. Defaults to the real current date. */
  now?: () => Date;
  db?: MockDb;
}

export const DEFAULT_PAGE_SIZE = 12;

/**
 * In-browser implementation of the API used in Phase 1.
 * Data lives in memory only: a page refresh resets everything.
 */
export function createMockApi(options: MockApiOptions = {}): GalgaLookApi {
  const delayMs = options.delayMs ?? 300;
  const now = options.now ?? (() => new Date());
  const db = options.db ?? createMockDb();

  const wait = <T>(value: T): Promise<T> =>
    delayMs > 0
      ? new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), delayMs))
      : Promise.resolve(structuredClone(value));

  const byId = <T extends { id: string }>(items: T[], id: string | null | undefined) =>
    id ? items.find((x) => x.id === id) ?? null : null;

  const activeAssignmentFor = (wheelchairId: string) =>
    db.assignments.find((a) => a.wheelchairId === wheelchairId && a.endedAt === null) ?? null;

  const statusOf = (w: Wheelchair): WheelchairStatus =>
    deriveWheelchairStatus({
      lifecycle: w.lifecycle,
      condition: w.condition,
      hasActiveAssignment: activeAssignmentFor(w.id) !== null,
    });

  const toListItem = (w: Wheelchair): WheelchairListItem => {
    const model = byId(db.models, w.modelId);
    return {
      id: w.id,
      assetCode: w.assetCode,
      status: statusOf(w),
      modelName: model?.name ?? '—',
      manufacturer: model?.manufacturer ?? '—',
      categoryName: byId(db.categories, w.categoryId)?.name ?? '—',
      seatWidthCm: w.seatWidthCm,
      seatDepthCm: w.seatDepthCm,
      ageYears: ageInYears(w.acquisitionDate, now()),
      acquisitionDate: w.acquisitionDate,
      lastReportedLocationName: byId(db.locations, w.lastReportedLocationId)?.name ?? null,
      lastReportedAt: w.lastReportedAt,
      accessoryNames: w.accessoryIds
        .map((id) => byId(db.accessories, id)?.name)
        .filter((n): n is string => Boolean(n)),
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
  });

  const toAssignmentView = (a: MockDb['assignments'][number]): AssignmentView => {
    const patient = byId(db.patients, a.patientId);
    return {
      id: a.id,
      patientDisplayName: patient?.displayName ?? '—',
      patientInternalId: patient?.internalId ?? '—',
      patientDepartmentName: byId(db.departments, patient?.departmentId)?.name ?? '—',
      startedAt: a.startedAt,
      endedAt: a.endedAt,
      assignedBy: a.assignedBy,
    };
  };

  const recordMove = (w: Wheelchair, toLocationId: string, reason: string) => {
    db.locationEvents.push({
      id: `evt-local-${db.locationEvents.length + 1}`,
      wheelchairId: w.id,
      fromLocationId: w.lastReportedLocationId,
      toLocationId,
      at: new Date().toISOString(),
      actor: DEMO_ACTOR,
      reason,
    });
  };

  return {
    async getCatalogs() {
      return wait({
        categories: db.categories,
        models: db.models,
        accessories: db.accessories,
        departments: db.departments,
        locations: db.locations,
      });
    },

    async listWheelchairs(query: WheelchairQuery): Promise<Paginated<WheelchairListItem>> {
      const q = query.q?.trim().toLowerCase();
      let items = db.wheelchairs.map(toListItem);
      const raw = new Map(db.wheelchairs.map((w) => [w.id, w]));

      // "5", "0005", "WC-5" -> every chair whose number contains 5 (5, 15, 50...),
      // ignoring leading zeros; the exact match (WC-000005) is moved to the top below.
      const codeNumber = q ? parseChairCodeQuery(q) : null;
      const exactCode = codeNumber !== null ? formatAssetCode(codeNumber) : null;
      if (q && codeNumber !== null) {
        items = items.filter(
          (item) =>
            chairCodeContainsNumber(item.assetCode, codeNumber) || raw.get(item.id)!.serialNumber?.toLowerCase() === q,
        );
      } else if (q) {
        items = items.filter((item) => {
          const w = raw.get(item.id)!;
          return [item.assetCode, w.serialNumber ?? '', item.modelName, item.manufacturer].some((field) =>
            field.toLowerCase().includes(q),
          );
        });
      }
      if (query.statuses?.length) items = items.filter((i) => query.statuses!.includes(i.status));
      if (query.categoryId) items = items.filter((i) => raw.get(i.id)!.categoryId === query.categoryId);
      if (query.locationId) {
        items = items.filter((i) => raw.get(i.id)!.lastReportedLocationId === query.locationId);
      }
      if (query.accessoryIds?.length) {
        items = items.filter((i) => query.accessoryIds!.every((a) => raw.get(i.id)!.accessoryIds.includes(a)));
      }
      const inRange = (v: number, min?: number, max?: number) =>
        (min === undefined || v >= min) && (max === undefined || v <= max);
      items = items.filter(
        (i) =>
          inRange(i.seatWidthCm, query.seatWidthMin, query.seatWidthMax) &&
          inRange(i.seatDepthCm, query.seatDepthMin, query.seatDepthMax) &&
          inRange(i.ageYears, query.ageMinYears, query.ageMaxYears),
      );

      const sortBy = query.sortBy ?? 'assetCode';
      const dir = query.sortDir === 'desc' ? -1 : 1;
      items.sort((a, b) => {
        const av = a[sortBy] ?? '';
        const bv = b[sortBy] ?? '';
        if (av < bv) return -1 * dir;
        if (av > bv) return 1 * dir;
        return a.assetCode.localeCompare(b.assetCode);
      });
      if (exactCode) {
        const exactIndex = items.findIndex((i) => i.assetCode === exactCode);
        if (exactIndex > 0) items.unshift(...items.splice(exactIndex, 1));
      }

      const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
      const total = items.length;
      const lastPage = Math.max(1, Math.ceil(total / pageSize));
      const page = Math.min(Math.max(1, query.page ?? 1), lastPage);
      const start = (page - 1) * pageSize;
      return wait({ items: items.slice(start, start + pageSize), total, page, pageSize });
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
        category: byId(db.categories, w.categoryId),
        accessories: db.accessories.filter((a) => w.accessoryIds.includes(a.id)),
        lastReportedLocation: byId(db.locations, w.lastReportedLocationId),
        currentAssignment: active ? toAssignmentView(active) : null,
        assignmentHistory: db.assignments
          .filter((a) => a.wheelchairId === w.id)
          .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
          .map(toAssignmentView),
        locationHistory: db.locationEvents
          .filter((e) => e.wheelchairId === w.id)
          .sort((a, b) => b.at.localeCompare(a.at))
          .map(toEventView),
      });
    },

    async createWheelchair(values: WheelchairFormValues) {
      const timestamp = new Date().toISOString();
      const w: Wheelchair = {
        id: crypto.randomUUID(),
        assetCode: formatAssetCode(db.nextAssetSequence++),
        ...values,
        lifecycle: 'active',
        lastReportedAt: values.lastReportedLocationId ? timestamp : null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      if (values.lastReportedLocationId) {
        db.locationEvents.push({
          id: `evt-local-${db.locationEvents.length + 1}`,
          wheelchairId: w.id,
          fromLocationId: null,
          toLocationId: values.lastReportedLocationId,
          at: timestamp,
          actor: DEMO_ACTOR,
          reason: 'קליטה למלאי',
        });
      }
      db.wheelchairs.push(w);
      return wait(w);
    },

    async updateWheelchair(id: string, values: WheelchairFormValues) {
      const index = db.wheelchairs.findIndex((x) => x.id === id);
      const current = db.wheelchairs[index];
      if (!current) throw new NotFoundError(`Wheelchair ${id} not found`);
      const timestamp = new Date().toISOString();
      const moved =
        values.lastReportedLocationId !== null && values.lastReportedLocationId !== current.lastReportedLocationId;
      if (moved) recordMove(current, values.lastReportedLocationId!, 'עדכון ידני בטופס');
      const updated: Wheelchair = {
        ...current,
        ...values,
        // Clearing the location in the form does not erase the last known report.
        lastReportedLocationId: values.lastReportedLocationId ?? current.lastReportedLocationId,
        lastReportedAt: moved ? timestamp : current.lastReportedAt,
        updatedAt: timestamp,
      };
      db.wheelchairs[index] = updated;
      return wait(updated);
    },

    async getDashboard(): Promise<DashboardSummary> {
      const byStatus = Object.fromEntries(WHEELCHAIR_STATUSES.map((s) => [s, 0])) as Record<WheelchairStatus, number>;
      for (const w of db.wheelchairs) byStatus[statusOf(w)]++;

      const nonRetired = db.wheelchairs.filter((w) => w.lifecycle !== 'retired');
      const byDepartment = db.departments.map((d) => ({
        departmentId: d.id,
        departmentName: d.name,
        physicallyReported: nonRetired.filter(
          (w) => byId(db.locations, w.lastReportedLocationId)?.departmentId === d.id,
        ).length,
        assignedToPatients: db.assignments.filter(
          (a) => a.endedAt === null && byId(db.patients, a.patientId)?.departmentId === d.id,
        ).length,
      }));

      const recentMoves = [...db.locationEvents]
        .filter((e) => e.fromLocationId !== null)
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 6)
        .map(toEventView);

      const totalOperational = OPERATIONAL_STATUSES.reduce((sum, s) => sum + byStatus[s], 0);
      return wait({ totalOperational, byStatus, byDepartment, recentMoves });
    },
  };
}

export { MOCK_REFERENCE_DATE };
