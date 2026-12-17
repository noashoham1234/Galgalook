import { z } from 'zod';
import type { PatientPresence } from './patients.ts';
import type { ReportChart } from './reports.ts';

/**
 * "פניות לפיזיותרפיה" (user spec 2026-12-14, replaces the earlier "פניות משפחה" draft – nothing of it
 * was built). Management passes a request of a patient's family / private caregiver to
 * physiotherapy; the physio manager and the physiotherapists who starred the patient's department
 * get it in the bell and move it "בקשה" → "בטיפול" → "טופל" (an optional note at "טופל"). Every step
 * notifies the sender. Never deleted; no contact details of who asked are kept.
 */

export const PHYSIO_REQUEST_SOURCES = ['family', 'private_caregiver'] as const;
export type PhysioRequestSource = (typeof PHYSIO_REQUEST_SOURCES)[number];
export const PHYSIO_REQUEST_SOURCE_LABELS: Record<PhysioRequestSource, string> = {
  family: 'בן/בת משפחה',
  private_caregiver: 'מטפל/ת פרטי/ת',
};

export const PHYSIO_REQUEST_STATUSES = ['requested', 'in_progress', 'done'] as const;
export type PhysioRequestStatus = (typeof PHYSIO_REQUEST_STATUSES)[number];
export const PHYSIO_REQUEST_STATUS_LABELS: Record<PhysioRequestStatus, string> = {
  requested: 'בקשה',
  in_progress: 'בטיפול',
  done: 'טופל',
};

export const PHYSIO_REQUEST_LIMITS = { contentMax: 2000, noteMax: 500 } as const;

export const PHYSIO_REQUEST_MESSAGES = {
  contentRequired: 'יש לכתוב את תוכן הבקשה',
  contentTooLong: `אפשר עד ${PHYSIO_REQUEST_LIMITS.contentMax} תווים`,
  noteTooLong: `אפשר עד ${PHYSIO_REQUEST_LIMITS.noteMax} תווים`,
  patientRequired: 'יש לבחור מטופל/ת',
  sourceRequired: 'יש לבחור מי פנה',
  notFound: 'הבקשה לא נמצאה.',
  patientNotFound: 'המטופל/ת לא נמצא/ה.',
  /** "טופל" is the last step: nothing comes after it, and there is no way back. */
  alreadyDone: 'הבקשה כבר טופלה.',
  alreadyInProgress: 'הבקשה כבר בטיפול.',
} as const;

export const createPhysioRequestSchema = z.object({
  patientId: z.uuid({ error: PHYSIO_REQUEST_MESSAGES.patientRequired }),
  source: z.enum(PHYSIO_REQUEST_SOURCES, { error: PHYSIO_REQUEST_MESSAGES.sourceRequired }),
  content: z
    .string({ error: PHYSIO_REQUEST_MESSAGES.contentRequired })
    .trim()
    .min(1, { error: PHYSIO_REQUEST_MESSAGES.contentRequired })
    .max(PHYSIO_REQUEST_LIMITS.contentMax, { error: PHYSIO_REQUEST_MESSAGES.contentTooLong }),
});
export type CreatePhysioRequestInput = z.input<typeof createPhysioRequestSchema>;

/**
 * Moving a request on: "בטיפול" ("קיבלתי – בטיפול") or "טופל" (with an optional note). "טופל"
 * straight from "בקשה" is allowed – the "בטיפול" step is recorded at the same moment (user, 2026-12-14).
 */
export const changePhysioRequestSchema = z.object({
  status: z.enum(['in_progress', 'done']),
  note: z
    .string()
    .trim()
    .max(PHYSIO_REQUEST_LIMITS.noteMax, { error: PHYSIO_REQUEST_MESSAGES.noteTooLong })
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
});
export type ChangePhysioRequestInput = z.input<typeof changePhysioRequestSchema>;

export interface PhysioRequestPatient {
  id: string;
  displayName: string;
  departmentId: string;
  departmentName: string;
  presence: PatientPresence;
}

export interface PhysioRequestView {
  id: string;
  number: number;
  patient: PhysioRequestPatient;
  source: PhysioRequestSource;
  content: string;
  status: PhysioRequestStatus;
  createdAt: string;
  createdBy: { id: string; fullName: string };
  takenAt: string | null;
  takenBy: string | null;
  doneAt: string | null;
  doneBy: string | null;
  doneNote: string | null;
}

/** The list: `open` = "בקשה" + "בטיפול" (oldest first), `done` = "טופל" (newest first), `all` = a patient's history. */
export interface PhysioRequestQuery {
  tab?: 'open' | 'done' | 'all';
  /** Management: only the requests I sent ("רק שלי"). */
  mine?: boolean;
  patientId?: string;
}

/** "מחכה 3 ימים" / "מחכה 5 שעות" / "מחכה פחות משעה" – from sending until now (or until "טופל"). */
export function waitingText(from: string | Date, until: string | Date = new Date(), word = 'מחכה'): string {
  const hours = Math.max(0, (new Date(until).getTime() - new Date(from).getTime()) / 3_600_000);
  if (hours < 1) return `${word} פחות משעה`;
  if (hours < 24) {
    const h = Math.floor(hours);
    return h === 1 ? `${word} שעה` : `${word} ${h} שעות`;
  }
  const d = Math.floor(hours / 24);
  return d === 1 ? `${word} יום` : `${word} ${d} ימים`;
}

/**
 * A length of time in words, rounded to half a day (user, 2026-12-17): "פחות מיום", "יום אחד", "יום וחצי",
 * "יומיים", "יומיים וחצי", "3 ימים", "3 וחצי ימים"… The one place for every handling / waiting average.
 */
export function daysText(days: number | null): string {
  if (days === null) return '–';
  if (days < 0.75) return 'פחות מיום';
  const halves = Math.round(days * 2);
  const whole = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  if (whole === 1) return half ? 'יום וחצי' : 'יום אחד';
  if (whole === 2) return half ? 'יומיים וחצי' : 'יומיים';
  return half ? `${whole} וחצי ימים` : `${whole} ימים`;
}

/** Whole days since `from` (a request that is waiting). */
export const daysSince = (from: string | Date, now: Date = new Date()): number => Math.max(0, Math.floor((now.getTime() - new Date(from).getTime()) / 86_400_000));

/** The same for a time kept in hours (the statistics of "פניות לפיזיותרפיה"). */
export const durationText = (hours: number | null): string => daysText(hours === null ? null : hours / 24);

/** Statistics of a period ("טופלו" = reached "טופל" in the period). */
export interface PhysioRequestStatsRow {
  label: string;
  handled: number;
  /** Average hours from sending until "טופל" (null when none). */
  averageHours: number | null;
}

export interface PhysioRequestStats {
  periodLabel: string;
  from: string;
  to: string;
  handled: number;
  averageHours: number | null;
  /** Sent in the period (any step). */
  sent: number;
  byDepartment: PhysioRequestStatsRow[];
  bySource: PhysioRequestStatsRow[];
}

/**
 * The charts of the statistics (2026-12-15) – the requests screen and the "פניות לפיזיותרפיה" report draw
 * the same: handled by department, by who asked (with the share), and the average handling time by department.
 */
export function physioRequestCharts(stats: Pick<PhysioRequestStats, 'handled' | 'byDepartment' | 'bySource'>): ReportChart[] {
  const none = 'אין פניות שטופלו בתקופה הזו.';
  const share = (n: number) => (stats.handled ? ` (${Math.round((n / stats.handled) * 100)}%)` : '');
  return [
    {
      title: 'טופלו לפי מחלקה',
      valueLabel: 'טופלו',
      rows: stats.byDepartment.map((r) => ({ label: r.label, value: r.handled, text: String(r.handled) })),
      emptyText: none,
    },
    {
      title: 'לפי מי פנה',
      valueLabel: 'טופלו',
      rows: stats.handled ? stats.bySource.map((r) => ({ label: r.label, value: r.handled, text: `${r.handled}${share(r.handled)}` })) : [],
      emptyText: none,
    },
    {
      title: 'זמן טיפול ממוצע לפי מחלקה',
      valueLabel: 'זמן טיפול ממוצע',
      rows: stats.byDepartment.map((r) => ({ label: r.label, value: r.averageHours ?? 0, text: durationText(r.averageHours) })),
      emptyText: none,
    },
  ];
}
