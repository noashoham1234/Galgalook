import {
  deriveChairLocationId,
  deriveWheelchairStatus,
  formatAssetCode,
  formatPatientName,
  formatSeatSize,
  type AssignmentView,
  type PatientName,
  type Location,
  type LocationEventView,
  type Wheelchair,
  type WheelchairListItem,
} from '@galgalook/shared';
import type { Prisma } from '../generated/prisma/client.ts';

/**
 * Converts database rows into the shapes the web app uses (see views.ts in
 * @galgalook/shared). Status and location are derived here, never stored.
 */

/** What every chair query loads: catalogs, storage room and the ACTIVE assignment. */
export const chairInclude = {
  model: true,
  seatSize: true,
  storageLocation: true,
  accessories: true,
  assignments: {
    where: { endedAt: null },
    include: { patient: { include: { department: { include: { location: true } } } } },
  },
} satisfies Prisma.WheelchairInclude;

export type ChairRow = Prisma.WheelchairGetPayload<{ include: typeof chairInclude }>;
type LocationRow = Prisma.LocationGetPayload<object>;

/** Shown when nobody is recorded as the actor (demo data, setup scripts). */
export const SYSTEM_ACTOR = 'מערכת';

/** Name shown for a patient: "שם משפחה שם פרטי". */
export function patientName(patient: PatientName): string {
  return formatPatientName(patient);
}

export function toLocation(row: LocationRow): Location {
  return { id: row.id, name: row.name, type: row.type, departmentId: row.departmentId, floor: row.floor, color: row.color, active: row.active };
}

/** The derived location row: patient's department when assigned, else the storage room, none when retired. */
export function chairLocation(chair: ChairRow): LocationRow | null {
  const active = chair.assignments[0];
  const departmentLocation = active?.patient.department.location ?? null;
  const id = deriveChairLocationId({
    lifecycle: chair.lifecycle,
    assignedDepartmentLocationId: departmentLocation?.id ?? null,
    storageLocationId: chair.storageLocationId,
  });
  if (!id) return null;
  return departmentLocation?.id === id ? departmentLocation : chair.storageLocation;
}

export function chairStatus(chair: ChairRow) {
  return deriveWheelchairStatus({
    lifecycle: chair.lifecycle,
    condition: chair.condition,
    hasActiveAssignment: chair.assignments.length > 0,
  });
}

export function toWheelchair(chair: ChairRow): Wheelchair {
  return {
    id: chair.id,
    assetCode: formatAssetCode(chair.assetNumber),
    modelId: chair.modelId,
    seatSizeId: chair.seatSizeId,
    manufacturer: chair.manufacturer,
    footrestType: chair.footrestType,
    armrestType: chair.armrestType,
    acquisitionDate: chair.acquisitionDate ? chair.acquisitionDate.toISOString().slice(0, 10) : null,
    serialNumber: chair.serialNumber,
    accessoryIds: chair.accessories.map((a) => a.accessoryTypeId),
    notes: chair.notes,
    condition: chair.condition,
    lifecycle: chair.lifecycle,
    storageLocationId: chair.storageLocationId,
    ownership: chair.ownership,
    ownerPatientId: chair.ownerPatientId,
    retiredAt: chair.retiredAt?.toISOString() ?? null,
    retirementReason: chair.retirementReason,
    createdAt: chair.createdAt.toISOString(),
    updatedAt: chair.updatedAt.toISOString(),
  };
}

export function toListItem(chair: ChairRow): WheelchairListItem {
  const active = chair.assignments[0];
  const location = chairLocation(chair);
  return {
    id: chair.id,
    assetCode: formatAssetCode(chair.assetNumber),
    status: chairStatus(chair),
    lifecycle: chair.lifecycle,
    condition: chair.condition,
    modelName: chair.model.name,
    seatSizeLabel: formatSeatSize(chair.seatSize),
    ownership: chair.ownership,
    patient: active
      ? { id: active.patient.id, displayName: patientName(active.patient), departmentName: active.patient.department.name, active: active.patient.active }
      : null,
    location: location ? { id: location.id, name: location.name, type: location.type } : null,
  };
}

export const assignmentInclude = {
  patient: { include: { department: true } },
  assignedBy: { select: { fullName: true } },
  endedBy: { select: { fullName: true } },
} satisfies Prisma.AssignmentInclude;

export function toAssignmentView(a: Prisma.AssignmentGetPayload<{ include: typeof assignmentInclude }>): AssignmentView {
  return {
    id: a.id,
    patientId: a.patientId,
    patientDisplayName: patientName(a.patient),
    patientDepartmentName: a.patient.department.name,
    patientLeft: !a.patient.active,
    startedAt: a.startedAt.toISOString(),
    endedAt: a.endedAt?.toISOString() ?? null,
    assignedBy: a.assignedBy?.fullName ?? SYSTEM_ACTOR,
    endedBy: a.endedAt ? (a.endedBy?.fullName ?? SYSTEM_ACTOR) : null,
    startNote: a.startNote,
    endNote: a.endNote,
    endCondition: a.endCondition,
  };
}

export const eventInclude = {
  fromLocation: { select: { name: true } },
  toLocation: { select: { name: true } },
  actor: { select: { fullName: true } },
  wheelchair: { select: { assetNumber: true } },
} satisfies Prisma.LocationEventInclude;

export function toEventView(e: Prisma.LocationEventGetPayload<{ include: typeof eventInclude }>): LocationEventView {
  return {
    id: e.id,
    wheelchairId: e.wheelchairId,
    assetCode: formatAssetCode(e.wheelchair.assetNumber),
    fromLocationName: e.fromLocation?.name ?? null,
    toLocationName: e.toLocation.name,
    at: e.at.toISOString(),
    actor: e.actor?.fullName ?? SYSTEM_ACTOR,
    reason: e.reason,
  };
}
