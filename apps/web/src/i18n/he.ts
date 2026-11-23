import type {
  ArmrestType,
  Condition,
  FootrestType,
  LocationType,
  WheelchairSortField,
  WheelchairStatus,
} from '@galgalook/shared';

/** Hebrew labels for domain values. Keep all enum labels here. */

export const statusLabels: Record<WheelchairStatus, string> = {
  available: 'זמין',
  assigned: 'משויך',
  in_repair: 'בתיקון',
  retired: 'הוצא משימוש',
};

export const conditionLabels: Record<Condition, string> = {
  ready: 'תקין',
  in_repair: 'בתיקון',
};

export const locationTypeLabels: Record<LocationType, string> = {
  department: 'מחלקה',
  storage: 'מחסן',
  maintenance: 'תחזוקה',
  other: 'אחר',
};

export const footrestLabels: Record<FootrestType, string> = {
  swing_away: 'מתקפלת לצד',
  elevating: 'מתרוממת',
  fixed: 'קבועה',
  none: 'ללא',
};

export const armrestLabels: Record<ArmrestType, string> = {
  fixed: 'קבועה',
  removable: 'נשלפת',
  flip_up: 'מתרוממת לאחור',
  height_adjustable: 'מתכווננת בגובה',
};

/**
 * Sort choices shown to users, phrased per field instead of "ascending/descending".
 * The order here is the order in the sort dropdown.
 */
export const sortOptions: ReadonlyArray<{ field: WheelchairSortField; dir: 'asc' | 'desc'; label: string }> = [
  { field: 'assetCode', dir: 'asc', label: 'קוד כיסא: מהראשון לאחרון' },
  { field: 'assetCode', dir: 'desc', label: 'קוד כיסא: מהאחרון לראשון' },
  { field: 'acquisitionDate', dir: 'asc', label: 'תאריך רכישה: מהישן לחדש' },
  { field: 'acquisitionDate', dir: 'desc', label: 'תאריך רכישה: מהחדש לישן' },
  { field: 'seatWidthCm', dir: 'asc', label: 'רוחב מושב: מהקטן לגדול' },
  { field: 'seatWidthCm', dir: 'desc', label: 'רוחב מושב: מהגדול לקטן' },
  { field: 'seatDepthCm', dir: 'asc', label: 'עומק מושב: מהקטן לגדול' },
  { field: 'seatDepthCm', dir: 'desc', label: 'עומק מושב: מהגדול לקטן' },
  { field: 'lastReportedAt', dir: 'desc', label: 'דיווח מיקום: מהחדש לישן' },
  { field: 'lastReportedAt', dir: 'asc', label: 'דיווח מיקום: מהישן לחדש' },
];

export const common = {
  demoData: 'נתוני הדגמה',
  demoDataExplanation: 'כל הנתונים במסך זה בדויים ונועדו להדגמה בלבד. שינויים נשמרים רק בדפדפן ונמחקים ברענון.',
  loading: 'טוען…',
  retry: 'נסו שוב',
  errorTitle: 'משהו השתבש',
  errorBody: 'לא הצלחנו לטעון את הנתונים. בדקו את החיבור ונסו שוב.',
  notReported: 'לא דווח',
  cm: 'ס"מ',
  years: (n: number) => (n === 1 ? 'שנה' : n === 0 ? 'פחות משנה' : `${n} שנים`),
  offline: 'אין חיבור לאינטרנט. הנתונים אינם מתעדכנים, ולא ניתן לשמור שינויים עד שהחיבור יחזור.',
} as const;
