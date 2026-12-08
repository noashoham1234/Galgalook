import type { NameLabelPatient } from '@galgalook/shared';

/**
 * A manual name label (2026-12-06; two free lines since 2026-12-08): typed on the print screen and
 * printed with the chosen patients, in the same design and background. "שורה ראשונה" takes the place
 * and size of the Hebrew name, "שורה שנייה" (optional, also Hebrew) those of the English name; the
 * department strip stays; no accessories, no transliteration. Never sent to the server, never saved,
 * never audited – it lives only on this screen.
 */
export interface ManualLabel {
  key: number;
  firstLine: string;
  secondLine: string;
  departmentName: string;
}

/** The label as the name-label layout expects it (an id that cannot clash with a patient's). */
export function manualToLabelPatient(m: ManualLabel): NameLabelPatient {
  const second = m.secondLine.trim();
  return {
    id: `manual-${m.key}`,
    firstName: null,
    lastName: null,
    firstNameEn: null,
    lastNameEn: null,
    displayName: m.firstLine.trim(),
    departmentName: m.departmentName,
    englishName: second || null,
    firstNameEnAuto: false,
    lastNameEnAuto: false,
    accessories: [],
  };
}
