import { formatEnglishName, formatPatientName, type NameLabelPatient } from '@galgalook/shared';

/**
 * A manual name label (2026-12-06): typed on the print screen for someone not in the system (or with
 * other details) and printed with the chosen patients, in the same design and background. It is
 * never sent to the server, never saved and never audited – it lives only on this screen.
 */
export interface ManualLabel {
  key: number;
  lastName: string;
  firstName: string;
  lastNameEn: string;
  firstNameEn: string;
  departmentName: string;
  accessories: string[];
}

/** The label as the name-label layout expects it (an id that cannot clash with a patient's). */
export function manualToLabelPatient(m: ManualLabel): NameLabelPatient {
  const names = {
    firstName: m.firstName.trim() || null,
    lastName: m.lastName.trim() || null,
    firstNameEn: m.firstNameEn.trim() || null,
    lastNameEn: m.lastNameEn.trim() || null,
  };
  return {
    id: `manual-${m.key}`,
    ...names,
    displayName: formatPatientName(names),
    departmentName: m.departmentName,
    englishName: formatEnglishName(names),
    firstNameEnAuto: false,
    lastNameEnAuto: false,
    accessories: m.accessories,
  };
}
