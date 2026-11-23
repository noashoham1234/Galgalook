/**
 * FICTIONAL DEMO DATA ONLY.
 * No real patients, staff, manufacturers or products. Patient names are
 * deliberately generic ("מטופל/ת הדגמה 07") so they can never be mistaken
 * for real people. Generated deterministically so screenshots and tests
 * are stable.
 */
import {
  formatAssetCode,
  type AccessoryType,
  type ArmrestType,
  type Assignment,
  type ChairCategory,
  type Condition,
  type Department,
  type FootrestType,
  type LifecycleState,
  type Location,
  type LocationEvent,
  type Patient,
  type Wheelchair,
  type WheelchairModel,
} from '@galgalook/shared';

/** Fixed "now" for the demo dataset so it is reproducible. */
export const MOCK_REFERENCE_DATE = new Date('2026-11-20T10:00:00.000Z');

export const DEMO_ACTOR = 'משתמש/ת הדגמה';

export interface MockDb {
  categories: ChairCategory[];
  models: WheelchairModel[];
  accessories: AccessoryType[];
  departments: Department[];
  locations: Location[];
  patients: Patient[];
  wheelchairs: Wheelchair[];
  assignments: Assignment[];
  locationEvents: LocationEvent[];
  nextAssetSequence: number;
}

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

export function createMockDb(): MockDb {
  const rnd = createRandom(20261120);

  const categories: ChairCategory[] = [
    { id: 'cat-manual', name: 'ידני', active: true },
    { id: 'cat-tilt', name: 'טילט', active: true },
    { id: 'cat-recline', name: 'שכיבה', active: true },
    { id: 'cat-transport', name: 'העברה', active: true },
    { id: 'cat-other', name: 'אחר', active: true },
  ];

  const models: WheelchairModel[] = [
    { id: 'model-1', name: 'קומפורט 100', manufacturer: 'יצרן הדגמה א׳', categoryId: 'cat-manual', active: true },
    { id: 'model-2', name: 'קומפורט 200 קל', manufacturer: 'יצרן הדגמה א׳', categoryId: 'cat-manual', active: true },
    { id: 'model-3', name: 'טילט פרו', manufacturer: 'יצרן הדגמה ב׳', categoryId: 'cat-tilt', active: true },
    { id: 'model-4', name: 'רילקס שכיבה', manufacturer: 'יצרן הדגמה ב׳', categoryId: 'cat-recline', active: true },
    { id: 'model-5', name: 'טרנספורט 50', manufacturer: 'יצרן הדגמה ג׳', categoryId: 'cat-transport', active: true },
  ];

  const accessories: AccessoryType[] = [
    { id: 'acc-cushion', name: 'כרית למניעת פצעי לחץ', active: true },
    { id: 'acc-headrest', name: 'משענת ראש', active: true },
    { id: 'acc-tray', name: 'מגש', active: true },
    { id: 'acc-belt', name: 'חגורת בטיחות', active: true },
    { id: 'acc-anti-tip', name: 'מונע התהפכות', active: true },
    { id: 'acc-lateral', name: 'תומכי צד', active: true },
    { id: 'acc-oxygen', name: 'מתקן לבלון חמצן', active: true },
  ];

  const departments: Department[] = [
    { id: 'dep-a', name: 'מחלקה סיעודית א׳', active: true },
    { id: 'dep-b', name: 'מחלקה סיעודית ב׳', active: true },
    { id: 'dep-c', name: 'מחלקה סיעודית מורכבת', active: true },
    { id: 'dep-rehab', name: 'מחלקת שיקום', active: true },
  ];

  const locations: Location[] = [
    { id: 'loc-dep-a', name: 'מחלקה סיעודית א׳', type: 'department', departmentId: 'dep-a', description: null, active: true },
    { id: 'loc-dep-b', name: 'מחלקה סיעודית ב׳', type: 'department', departmentId: 'dep-b', description: null, active: true },
    { id: 'loc-dep-c', name: 'מחלקה סיעודית מורכבת', type: 'department', departmentId: 'dep-c', description: null, active: true },
    { id: 'loc-dep-rehab', name: 'מחלקת שיקום', type: 'department', departmentId: 'dep-rehab', description: null, active: true },
    { id: 'loc-store-main', name: 'מחסן ראשי', type: 'storage', departmentId: null, description: 'קומת קרקע, ליד המעלית', active: true },
    { id: 'loc-store-physio', name: 'מחסן פיזיותרפיה', type: 'storage', departmentId: null, description: null, active: true },
    { id: 'loc-maint', name: 'חדר תחזוקה', type: 'maintenance', departmentId: null, description: null, active: true },
    { id: 'loc-physio-room', name: 'חדר טיפולי פיזיותרפיה', type: 'other', departmentId: null, description: null, active: true },
  ];

  const patients: Patient[] = Array.from({ length: 18 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return {
      id: `patient-${n}`,
      internalId: `P-DEMO-${String(i + 1).padStart(3, '0')}`,
      displayName: `מטופל/ת הדגמה ${n}`,
      departmentId: departments[i % departments.length]!.id,
      active: i < 17,
    };
  });

  const footrests: FootrestType[] = ['swing_away', 'swing_away', 'elevating', 'fixed', 'none'];
  const armrests: ArmrestType[] = ['removable', 'flip_up', 'fixed', 'height_adjustable'];
  const widths = [38, 40, 42, 43, 45, 46, 48, 50, 52, 56];
  const depths = [38, 40, 42, 43, 45, 48];

  const wheelchairs: Wheelchair[] = [];
  const assignments: Assignment[] = [];
  const locationEvents: LocationEvent[] = [];

  const TOTAL = 42;
  const ASSIGNED_COUNT = 16;
  let assignedSoFar = 0;
  let eventSeq = 0;
  let assignmentSeq = 0;

  for (let i = 0; i < TOTAL; i++) {
    const model = rnd.pick(models);
    const year = rnd.int(2013, 2026);
    const month = year === 2026 ? rnd.int(1, 9) : rnd.int(1, 12);
    const day = rnd.int(1, 28);
    const acquisitionDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const createdAt = `${acquisitionDate}T08:00:00.000Z`;

    // Decide lifecycle + condition with a fixed distribution.
    let lifecycle: LifecycleState = 'active';
    let condition: Condition = 'ready';
    if (i % 14 === 13) lifecycle = 'retired';
    else if (i % 10 === 7) condition = 'in_repair';

    const isAssignable = lifecycle === 'active' && condition === 'ready';
    const willAssign = isAssignable && assignedSoFar < ASSIGNED_COUNT && i % 3 !== 2;
    const patient = willAssign ? patients[assignedSoFar] : undefined;
    if (willAssign) assignedSoFar++;

    // Pick last reported location. Assignment and location are independent.
    let locationId: string | null;
    if (lifecycle === 'retired') locationId = 'loc-store-main';
    else if (condition === 'in_repair') locationId = 'loc-maint';
    else if (patient) {
      // Usually in the patient's ward, sometimes elsewhere (e.g. in therapy).
      locationId = i % 5 === 0 ? 'loc-physio-room' : `loc-${patient.departmentId}`;
    } else {
      locationId = i === 2 ? null : rnd.pick(['loc-store-main', 'loc-store-physio', 'loc-dep-a', 'loc-dep-rehab']);
    }

    const id = uuidFromIndex(1, i + 1);
    const lastReportedDaysAgo = rnd.int(0, 60);
    const lastReportedAt = locationId ? daysAgo(lastReportedDaysAgo, rnd.int(6, 15)) : null;

    const accessoryIds = accessories
      .filter(() => rnd.next() < 0.25)
      .map((a) => a.id);

    wheelchairs.push({
      id,
      assetCode: formatAssetCode(i + 1),
      modelId: model.id,
      categoryId: model.categoryId,
      seatWidthCm: rnd.pick(widths),
      seatDepthCm: rnd.pick(depths),
      footrestType: rnd.pick(footrests),
      armrestType: rnd.pick(armrests),
      acquisitionDate,
      serialNumber: i % 4 === 0 ? null : `DEMO-SN-${String(10000 + i * 37)}`,
      accessoryIds,
      notes: i % 6 === 0 ? 'הערת הדגמה: לבדוק לחץ אוויר בגלגלים בבדיקה הבאה.' : null,
      condition,
      lifecycle,
      lastReportedLocationId: locationId,
      lastReportedAt,
      createdAt,
      updatedAt: lastReportedAt ?? createdAt,
    });

    // Location history: received into main storage, then moved to current location.
    if (locationId) {
      locationEvents.push({
        id: `evt-${++eventSeq}`,
        wheelchairId: id,
        fromLocationId: null,
        toLocationId: 'loc-store-main',
        at: createdAt,
        actor: DEMO_ACTOR,
        reason: 'קליטה למלאי',
      });
      if (locationId !== 'loc-store-main') {
        locationEvents.push({
          id: `evt-${++eventSeq}`,
          wheelchairId: id,
          fromLocationId: 'loc-store-main',
          toLocationId: locationId,
          at: lastReportedAt!,
          actor: DEMO_ACTOR,
          reason: patient ? 'העברה למטופל/ת' : condition === 'in_repair' ? 'דיווח תקלה' : null,
        });
      }
    }

    // A past (ended) assignment on some chairs, to show history.
    if (i % 4 === 1) {
      const past = patients[17 - (i % 6)]!;
      assignments.push({
        id: `asg-${++assignmentSeq}`,
        wheelchairId: id,
        patientId: past.id,
        startedAt: daysAgo(400 + i * 3),
        endedAt: daysAgo(120 + i),
        assignedBy: DEMO_ACTOR,
      });
    }

    if (patient) {
      assignments.push({
        id: `asg-${++assignmentSeq}`,
        wheelchairId: id,
        patientId: patient.id,
        startedAt: daysAgo(lastReportedDaysAgo + rnd.int(1, 90)),
        endedAt: null,
        assignedBy: DEMO_ACTOR,
      });
    }
  }

  return {
    categories,
    models,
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
