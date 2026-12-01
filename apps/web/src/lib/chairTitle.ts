import type { ChairTitleParts } from '../api/types.ts';
import { chairTitleWords } from '../i18n/he.ts';

/**
 * The large title of a chair, used in the list and on the chair page:
 *
 * | State                 | Title                                   |
 * |-----------------------|-----------------------------------------|
 * | assigned + ready      | WC-000005 – patient name – department   |
 * | assigned + in repair  | WC-000005 – patient name – department   |
 * | unassigned + ready    | WC-000005 – פנוי – storage room         |
 * | unassigned + repair   | WC-000005 – storage room                |
 *
 * "בתיקון" is never in the title (decided 2026-12-01): the status tag next to it says it,
 * and the chair page shows the "הכיסא בתיקון" box.
 * | retired               | WC-000005 – הוצא משימוש                 |
 *
 * Returned as parts so the code can be shown left-to-right inside RTL text.
 */
export function chairTitleParts(chair: ChairTitleParts): [code: string, ...rest: string[]] {
  const code = chair.assetCode;
  if (chair.lifecycle === 'retired') return [code, chairTitleWords.retired];
  if (chair.patient) return [code, chair.patient.displayName, chair.patient.departmentName];
  const storage = chair.location?.name ?? chairTitleWords.unknownStorage;
  return chair.condition === 'in_repair' ? [code, storage] : [code, chairTitleWords.free, storage];
}

export const TITLE_SEPARATOR = ' – ';

/** Plain-text title, e.g. for accessible names and tests. */
export function chairTitle(chair: ChairTitleParts): string {
  return chairTitleParts(chair).join(TITLE_SEPARATOR);
}
