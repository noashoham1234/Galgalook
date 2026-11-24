import type { Condition, IsoDate, LifecycleState, SeatSize, WheelchairStatus } from './domain.ts';

/**
 * Derives the display status of a chair. Order matters:
 * retired > in repair > assigned > available.
 *
 * Availability is never stored as a free-text flag; it is always derived here.
 *
 * Repair does NOT end an assignment: an assigned chair that needs repair shows
 * "in_repair" but keeps its patient (it is still not available to anyone else).
 * Use `hasActiveAssignment` itself when counting chairs per patient/department.
 */
export function deriveWheelchairStatus(input: {
  lifecycle: LifecycleState;
  condition: Condition;
  hasActiveAssignment: boolean;
}): WheelchairStatus {
  if (input.lifecycle === 'retired') return 'retired';
  if (input.condition === 'in_repair') return 'in_repair';
  if (input.hasActiveAssignment) return 'assigned';
  return 'available';
}

/** A chair can be assigned only if it is active, ready and not already assigned. */
export function isAssignable(input: {
  lifecycle: LifecycleState;
  condition: Condition;
  hasActiveAssignment: boolean;
}): boolean {
  return deriveWheelchairStatus(input) === 'available';
}

/**
 * Whole years between the acquisition date and `now`.
 * Returns 0 for future dates. Uses UTC calendar dates to avoid time-zone drift.
 */
export function ageInYears(acquisitionDate: IsoDate, now: Date = new Date()): number {
  const acquired = new Date(`${acquisitionDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(acquired.getTime())) {
    throw new Error(`Invalid acquisition date: ${acquisitionDate}`);
  }
  let years = now.getUTCFullYear() - acquired.getUTCFullYear();
  const beforeAnniversary =
    now.getUTCMonth() < acquired.getUTCMonth() ||
    (now.getUTCMonth() === acquired.getUTCMonth() && now.getUTCDate() < acquired.getUTCDate());
  if (beforeAnniversary) years -= 1;
  return Math.max(0, years);
}

/** Formats a running number as an asset code, e.g. 124 -> "WC-000124". */
export function formatAssetCode(sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error(`Asset code sequence must be a positive integer, got ${sequence}`);
  }
  return `WC-${String(sequence).padStart(6, '0')}`;
}

export const ASSET_CODE_PATTERN = /^WC-\d{6}$/;

/** Statuses of chairs that are in working order ("תקינים"): available + assigned. */
export const OPERATIONAL_STATUSES = ['available', 'assigned'] as const satisfies readonly WheelchairStatus[];

/**
 * Recognises a search that is really a chair code, regardless of leading zeros
 * or the "WC" prefix: "5", "0005", "WC-5", "wc5", "WC 000005" -> 5.
 * Returns null for any other text (which is then searched as free text).
 */
export function parseChairCodeQuery(query: string): number | null {
  const match = /^(?:wc[\s-]*)?0*(\d{1,6})$/i.exec(query.trim());
  if (!match) return null;
  const n = Number(match[1]);
  return n > 0 ? n : null;
}

/**
 * True when the chair's number (without leading zeros) contains the searched
 * digits: number 5 matches WC-000005, WC-000015, WC-000050, WC-000125...
 */
export function chairCodeContainsNumber(assetCode: string, searched: number): boolean {
  const digits = assetCode.replace(/\D/g, '').replace(/^0+/, '');
  return digits.includes(String(searched));
}

/**
 * Where a chair is, derived from its state (never stored separately, so it can
 * never contradict the assignment):
 * - retired -> no location;
 * - actively assigned -> the location of the patient's department (also while in repair);
 * - otherwise -> the storage room it was added to / returned to.
 */
export function deriveChairLocationId(input: {
  lifecycle: LifecycleState;
  /** Location id of the department of the actively assigned patient, or null when unassigned. */
  assignedDepartmentLocationId: string | null;
  storageLocationId: string | null;
}): string | null {
  if (input.lifecycle === 'retired') return null;
  return input.assignedDepartmentLocationId ?? input.storageLocationId;
}

/** Seat size label as used by staff: width X depth, e.g. "45X40". */
export function formatSeatSize(size: Pick<SeatSize, 'widthCm' | 'depthCm'>): string {
  return `${size.widthCm}X${size.depthCm}`;
}

/** Orders seat sizes from small to large: by width, then by depth. */
export function compareSeatSizes(
  a: Pick<SeatSize, 'widthCm' | 'depthCm'>,
  b: Pick<SeatSize, 'widthCm' | 'depthCm'>,
): number {
  return a.widthCm - b.widthCm || a.depthCm - b.depthCm;
}
