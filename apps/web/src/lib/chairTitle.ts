import type { ChairTitleParts } from '../api/types.ts';
import { chairTitleWords } from '../i18n/he.ts';

/**
 * The large title of a chair, used in the list and on the chair page:
 *
 * | State                 | Title                                   |
 * |-----------------------|-----------------------------------------|
 * | assigned + ready      | WC-000005 – patient name – department   |
 * | assigned + in repair  | WC-000005 – patient name – בתיקון       |
 * | unassigned + ready    | WC-000005 – פנוי – storage room         |
 * | unassigned + repair   | WC-000005 – בתיקון – storage room       |
 * | retired               | WC-000005 – הוצא משימוש                 |
 *
 * Returned as parts so the code can be shown left-to-right inside RTL text.
 */
export function chairTitleParts(chair: ChairTitleParts): [code: string, ...rest: string[]] {
  const code = chair.assetCode;
  const inRepair = chair.condition === 'in_repair';
  if (chair.lifecycle === 'retired') return [code, chairTitleWords.retired];
  if (chair.patient) {
    return [code, chair.patient.displayName, inRepair ? chairTitleWords.inRepair : chair.patient.departmentName];
  }
  return [
    code,
    inRepair ? chairTitleWords.inRepair : chairTitleWords.free,
    chair.location?.name ?? chairTitleWords.unknownStorage,
  ];
}

export const TITLE_SEPARATOR = ' – ';

/** Plain-text title, e.g. for accessible names and tests. */
export function chairTitle(chair: ChairTitleParts): string {
  return chairTitleParts(chair).join(TITLE_SEPARATOR);
}
