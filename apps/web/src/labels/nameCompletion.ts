import {
  formatEnglishName,
  formatPatientName,
  transliterateEnglishName,
  transliterateHebrewName,
  type NameLabelPatient,
} from '@galgalook/shared';

/**
 * Name-label printing (2026-11-26): a name part missing in one language is
 * completed by transliteration from the other language – shown for checking
 * before printing (pages/labels/NameCompletions.tsx).
 */
export type NamePart = 'firstName' | 'lastName' | 'firstNameEn' | 'lastNameEn';
export type NameValues = Record<NamePart, string>;
/** Per patient: the values typed / suggested for the parts that are missing. */
export type Completions = Record<string, Partial<NameValues>>;

const OTHER: Record<NamePart, NamePart> = { firstName: 'firstNameEn', lastName: 'lastNameEn', firstNameEn: 'firstName', lastNameEn: 'lastName' };
export const LABELS: Record<NamePart, string> = {
  lastName: 'שם משפחה',
  firstName: 'שם פרטי',
  lastNameEn: 'שם משפחה באנגלית',
  firstNameEn: 'שם פרטי באנגלית',
};

/** The parts of a patient's name that are not stored (each has its other-language part). */
export function missingParts(p: NameLabelPatient): NamePart[] {
  return (['lastName', 'firstName', 'lastNameEn', 'firstNameEn'] as const).filter((k) => !p[k]);
}

/** Suggestion for a missing part, by transliteration from the other language. */
export function suggest(p: NameLabelPatient, part: NamePart): string {
  const source = p[OTHER[part]] ?? '';
  return part.endsWith('En') ? transliterateHebrewName(source) : transliterateEnglishName(source);
}

/** The label data with the completions applied (what will be printed). */
export function completedPatient(p: NameLabelPatient, typed: Partial<NameValues> = {}): NameLabelPatient {
  const value = (part: NamePart) => p[part] ?? (typed[part] ?? suggest(p, part)).trim() ?? null;
  const names = {
    firstName: value('firstName') || null,
    lastName: value('lastName') || null,
    firstNameEn: value('firstNameEn') || null,
    lastNameEn: value('lastNameEn') || null,
  };
  return { ...p, ...names, displayName: formatPatientName(names), englishName: formatEnglishName(names) };
}

