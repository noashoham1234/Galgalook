/**
 * The dashboard of management (user, 2026-12-17): "מנהל/ת מוסד" and "הנהלה בכירה". Counts only – never a
 * patient's name. GET /dashboard/management; `physio` and `requests` are sent only to "מנהל/ת מוסד".
 */

/** "N יותר מ־30 יום" under "בתיקון". */
export const MANAGEMENT_REPAIR_OVERDUE_DAYS = 30;
/** A chair request waiting this many days or more is marked. */
export const REQUEST_WAIT_WARNING_DAYS = 5;
/** "זמן ממוצע מבקשה עד שהכיסא נוסף": requests that became "התקבל" in the last this many days. */
export const REQUEST_AVERAGE_WINDOW_DAYS = 365;

export interface ManagementDashboard {
  chairs: {
    /** Every chair in the institution that is not retired – private chairs too. = inUse + available + inRepair. */
    total: number;
    /** Of them, added to the system since the start of the calendar quarter. */
    addedThisQuarter: number;
    inUse: number;
    /** inUse out of total, rounded (0 when there are no chairs). */
    inUsePercent: number;
    available: number;
    inRepair: number;
    /** Of inRepair, more than MANAGEMENT_REPAIR_OVERDUE_DAYS days. */
    repairOverdue: number;
    /** How many of total are private. */
    private: number;
  };
  /** Chairs of the patients of each active department (in repair too), most chairs first. */
  byDepartment: Array<{ departmentId: string; name: string; institution: number; private: number }>;
  year: number;
  /** Institution chairs: bought by acquisition date (as in the "רכישות" report), retired by the retirement date. */
  quarters: Array<{ quarter: 1 | 2 | 3 | 4; purchased: number; retired: number }>;
  physio?: {
    /** Sent since the start of the quarter; the status and source counts are of these. */
    sent: number;
    /** Not handled yet – from any time. */
    openNow: number;
    /** Average hours from sending to "טופל" of those handled this quarter. */
    averageHours: number | null;
    byStatus: { requested: number; in_progress: number; done: number };
    bySource: { family: number; private_caregiver: number };
  };
  requests?: {
    /** Every request still waiting, the longest waiting first. */
    waiting: Array<{ id: string; modelName: string; seatSizeLabel: string; departmentName: string; reason: string | null; days: number }>;
    /** Average days from the request until the chair was added (null when none yet). */
    averageDays: number | null;
  };
}
