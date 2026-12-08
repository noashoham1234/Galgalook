/**
 * DEMO DATA – used by the in-browser mock API and by the database seed (dev only).
 * Department, storage-room, model and seat-size names come from the real
 * catalogs (catalogs.ts). Everything else is FICTIONAL:
 * patient names are deliberately generic ("מטופל/ת הדגמה 07") so they can never
 * be mistaken for real people, and manufacturers are "יצרן הדגמה".
 * Generated deterministically so screenshots and tests are stable.
 */
import {
  DEMO_ACCESSORY_NAMES,
  INITIAL_DEPARTMENTS,
  INITIAL_MODELS,
  INITIAL_SEAT_SIZES,
  INITIAL_STORAGE_ROOMS,
} from './catalogs.ts';
import type {
  AccessoryType,
  ArmrestType,
  Assignment,
  Condition,
  Department,
  FootrestType,
  LifecycleState,
  Location,
  LocationEvent,
  Patient,
  SeatSize,
  Wheelchair,
  WheelchairModel,
} from './domain.ts';
import { formatAssetCode } from './rules.ts';
import { INITIAL_PLACE_COLORS } from './place-colors.ts';

/** Fixed "now" for the demo dataset so it is reproducible. */
export const MOCK_REFERENCE_DATE = new Date('2026-11-20T10:00:00.000Z');

export const DEMO_ACTOR = 'משתמש/ת הדגמה';

/** Reasons written to the movement history. */
export const MOVE_REASONS = {
  received: 'קליטה למלאי',
  assigned: 'שיוך למטופל/ת',
  returned: 'החזרה למחסן',
  storageMove: 'העברה בין מחסנים',
} as const;

export interface DemoData {
  models: WheelchairModel[];
  seatSizes: SeatSize[];
  accessories: AccessoryType[];
  departments: Department[];
  locations: Location[];
  patients: Patient[];
  wheelchairs: Wheelchair[];
  assignments: Assignment[];
  locationEvents: LocationEvent[];
  nextAssetSequence: number;
}

/** Location id of a department's location ("dep-sapir" -> "loc-sapir"). */
export const departmentLocationId = (departmentId: string) => departmentId.replace(/^dep-/, 'loc-');

/** Small deterministic pseudo-random generator (mulberry32). */
function createRandom(seed: number) {
  let a = seed;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T,
  };
}

function uuidFromIndex(prefix: number, index: number): string {
  const hex = (prefix * 100000 + index).toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}

const daysAgo = (days: number, hour = 9) => {
  const d = new Date(MOCK_REFERENCE_DATE);
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hour, (days * 7) % 60, 0, 0);
  return d.toISOString();
};

/**
 * Builds the demo dataset. Ids are readable slugs ("dep-sapir", "model-tis",
 * "size-45x40") except chairs, which use UUIDs; the database seed maps slugs
 * to real ids through the natural keys (names, sizes, internal ids).
 */
export function createDemoData(): DemoData {
  const rnd = createRandom(20261120);

  const models: WheelchairModel[] = INITIAL_MODELS.map((m, i) => ({
    id: `model-${m.key}`,
    name: m.name,
    sortOrder: i + 1,
    active: true,
  }));

  const seatSizes: SeatSize[] = INITIAL_SEAT_SIZES.map((s) => ({
    id: `size-${s.widthCm}x${s.depthCm}`,
    widthCm: s.widthCm,
    depthCm: s.depthCm,
    active: true,
  }));

  const accessories: AccessoryType[] = DEMO_ACCESSORY_NAMES.map((name, i) => ({ id: `acc-${i + 1}`, name, active: true }));

  const departments: Department[] = INITIAL_DEPARTMENTS.map((d) => ({ id: `dep-${d.key}`, name: d.name, active: true }));

  const storageRooms: Location[] = INITIAL_STORAGE_ROOMS.map((r) => ({
    id: `loc-${r.key}`,
    name: r.name,
    type: 'storage' as const,
    departmentId: null,
    floor: null,
    color: INITIAL_PLACE_COLORS[r.name]!,
    active: true,
  }));

  // Every department is also a location.
  const locations: Location[] = [
    ...departments.map((d) => ({
      id: departmentLocationId(d.id),
      name: d.name,
      type: 'department' as const,
      departmentId: d.id,
      floor: null,
      color: INITIAL_PLACE_COLORS[d.name]!,
      active: true,
    })),
    ...storageRooms,
  ];

  // Uneven spread over the departments, so the dashboard chart shows differences.
  const patientDepartmentIndex = [0, 0, 0, 1, 2, 2, 3, 3, 3, 3, 4, 5, 5, 6, 6, 6, 7, 8, 8, 9, 1, 2, 4, 7, 9, 0, 5, 6, 8, 3];
  const patients: Patient[] = patientDepartmentIndex.map((departmentIndex, i) => {
    const n = String(i + 1).padStart(2, '0');
    return {
      id: `patient-${n}`,
      // Displayed "הדגמה מטופל/ת 07" (last name first).
      firstName: `מטופל/ת ${n}`,
      lastName: 'הדגמה',
      // English name for the name label (fictional): "HADGAMA PATIENT 07".
      firstNameEn: `Patient ${n}`,
      lastNameEn: 'Hadgama',
      departmentId: departments[departmentIndex]!.id,
      active: i < 29,
    };
  });

  const footrests: FootrestType[] = ['swing_away', 'swing_away', 'elevating', 'fixed', 'none'];
  const armrests: ArmrestType[] = ['removable', 'flip_up', 'fixed', 'height_adjustable'];
  const manufacturers = ['יצרן הדגמה א׳', 'יצרן הדגמה ב׳', 'יצרן הדגמה ג׳'];

  const wheelchairs: Wheelchair[] = [];
  const assignments: Assignment[] = [];
  const locationEvents: LocationEvent[] = [];

  const TOTAL = 42;
  const ASSIGNED_COUNT = 20;
  let assignedSoFar = 0;
  let eventSeq = 0;
  let assignmentSeq = 0;
  const move = (wheelchairId: string, from: string | null, to: string, at: string, reason: string) =>
    locationEvents.push({ id: `evt-${++eventSeq}`, wheelchairId, fromLocationId: from, toLocationId: to, at, actor: DEMO_ACTOR, reason });

  for (let i = 0; i < TOTAL; i++) {
    const id = uuidFromIndex(1, i + 1);
    const createdAt = daysAgo(700 + i * 5, 8);

    // Fixed distribution, so every combination exists in the demo:
    // retired, assigned + ready, assigned + in repair, unassigned + ready, unassigned + in repair.
    let lifecycle: LifecycleState = 'active';
    let condition: Condition = 'ready';
    if (i % 14 === 13) lifecycle = 'retired';
    else if (i % 9 === 4 || i % 11 === 5) condition = 'in_repair';

    const willAssign = lifecycle === 'active' && assignedSoFar < ASSIGNED_COUNT && i % 3 !== 2;
    const patient = willAssign ? patients[assignedSoFar] : undefined;
    if (willAssign) assignedSoFar++;

    // The storage room the chair was received into (and returns to).
    const storageId = rnd.pick(storageRooms).id;

    // Optional details: some chairs have them, some do not.
    const hasPurchaseDate = i % 7 !== 6;
    const year = rnd.int(2013, 2026);
    const month = year === 2026 ? rnd.int(1, 9) : rnd.int(1, 12);
    const acquisitionDate = hasPurchaseDate
      ? `${year}-${String(month).padStart(2, '0')}-${String(rnd.int(1, 28)).padStart(2, '0')}`
      : null;

    wheelchairs.push({
      id,
      assetCode: formatAssetCode(i + 1),
      // The first six models only: the demo stays as it was before "כיסא קל משקל" (2026-12-08).
      modelId: rnd.pick(models.slice(0, 6)).id,
      // The first five sizes only: demo chairs keep the sizes they had before 60X45 was added.
      seatSizeId: rnd.pick(seatSizes.slice(0, 5)).id,
      manufacturer: i % 5 === 3 ? null : rnd.pick(manufacturers),
      footrestType: i % 6 === 5 ? null : rnd.pick(footrests),
      armrestType: i % 6 === 5 ? null : rnd.pick(armrests),
      acquisitionDate,
      serialNumber: i % 4 === 0 ? null : `DEMO-SN-${String(10000 + i * 37)}`,
      accessoryIds: accessories.filter(() => rnd.next() < 0.25).map((a) => a.id),
      notes: i % 6 === 0 ? 'הערת הדגמה: לבדוק לחץ אוויר בגלגלים בבדיקה הבאה.' : null,
      condition,
      lifecycle,
      // An assigned chair is in its patient's department, so it has no storage room.
      storageLocationId: patient ? null : storageId,
      ownership: 'institution',
      ownerPatientId: null,
      retiredAt: lifecycle === 'retired' ? daysAgo(30 + i, 10) : null,
      retirementReason: lifecycle === 'retired' ? 'שלדה סדוקה (נתוני הדגמה)' : null,
      createdAt,
      updatedAt: createdAt,
    });

    // History: received into storage -> (past patient and back) -> (current patient).
    move(id, null, storageId, createdAt, MOVE_REASONS.received);

    if (i % 4 === 1) {
      const past = patients[29 - (i % 6)]!;
      const startedAt = daysAgo(400 + i * 3);
      const endedAt = daysAgo(120 + i);
      assignments.push({ id: `asg-${++assignmentSeq}`, wheelchairId: id, patientId: past.id, startedAt, endedAt, assignedBy: DEMO_ACTOR });
      const pastWard = departmentLocationId(past.departmentId);
      move(id, storageId, pastWard, startedAt, MOVE_REASONS.assigned);
      move(id, pastWard, storageId, endedAt, MOVE_REASONS.returned);
    }

    if (patient) {
      const startedAt = daysAgo(rnd.int(1, 100), rnd.int(7, 15));
      assignments.push({ id: `asg-${++assignmentSeq}`, wheelchairId: id, patientId: patient.id, startedAt, endedAt: null, assignedBy: DEMO_ACTOR });
      move(id, storageId, departmentLocationId(patient.departmentId), startedAt, MOVE_REASONS.assigned);
      wheelchairs[wheelchairs.length - 1]!.updatedAt = startedAt;
    }
  }

  return {
    models,
    seatSizes,
    accessories,
    departments,
    locations,
    patients,
    wheelchairs,
    assignments,
    locationEvents,
    nextAssetSequence: TOTAL + 1,
  };
}
