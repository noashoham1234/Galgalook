import type { InstitutionSettings, NameLabelPatient } from '@galgalook/shared';
import type { LabelPage, PageItem } from './types.ts';

/**
 * Patient name label (from the institution's sample, decided 2026-11-25):
 * A5 landscape (210 × 148.5 mm), two per A4 portrait page with a cut line
 * between them. Printed in color and slipped into a plastic sleeve or
 * laminated, so plain paper – but everything stays inside a safe margin.
 *
 * Top to bottom: a colored strip with a white, outlined box holding
 * "מחלקת X"; the Hebrew name, very large; the English name in capitals
 * (serif); a smaller right-aligned "ציוד נלווה: …"; the logo bottom left.
 * An optional background picture is printed semi-transparent behind it all.
 */

export const NAME_LABEL = {
  pageWidthMm: 210,
  pageHeightMm: 297,
  labelHeightMm: 148.5,
  /** Safe margin inside each label: nothing important is closer to the edge. */
  marginMm: 8,
  /** Background picture strength (the text must stay readable). */
  backgroundOpacity: 0.22,
} as const;

const INK = '#111827';
const BOX_OUTLINE = '#1f2933';
const CUT = '#9aa5b4';

export type NameLabelStyle = Pick<InstitutionSettings, 'logo' | 'background' | 'stripColor' | 'departmentColor'>;

/** Everything of one label whose top edge is at `top` (mm). */
export function nameLabelItems(patient: NameLabelPatient, style: NameLabelStyle, top: number): PageItem[] {
  const { pageWidthMm: w, labelHeightMm: h, marginMm: m } = NAME_LABEL;
  const cx = w / 2;
  const items: PageItem[] = [];
  if (style.background) {
    items.push({ kind: 'image', x: 0, y: top, w, h, href: style.background, fit: 'cover', opacity: NAME_LABEL.backgroundOpacity });
  }
  // 1. The strip with the department box.
  const stripTop = top + m;
  const stripHeight = 34;
  const box = { x: 38, y: stripTop + 5, w: w - 76, h: stripHeight - 10 };
  items.push(
    { kind: 'rect', x: m, y: stripTop, w: w - 2 * m, h: stripHeight, fill: style.stripColor },
    { kind: 'rect', x: box.x, y: box.y, w: box.w, h: box.h, fill: '#ffffff', stroke: BOX_OUTLINE, lineWidthMm: 0.6 },
    {
      kind: 'text',
      x: cx,
      y: box.y + box.h / 2 + 3.4,
      text: `מחלקת ${patient.departmentName}`,
      sizePt: 28,
      minSizePt: 14,
      maxWidth: box.w - 8,
      font: 'sans-bold',
      align: 'center',
      color: style.departmentColor,
    },
  );
  // 2–3. The names (the Hebrew name moves down a little when there is no English line).
  items.push({
    kind: 'text',
    x: cx,
    y: top + (patient.englishName ? 79 : 86),
    text: patient.displayName,
    sizePt: 54,
    minSizePt: 24,
    maxWidth: w - 2 * m - 6,
    font: 'sans-bold',
    align: 'center',
    color: INK,
  });
  if (patient.englishName) {
    items.push({
      kind: 'text',
      x: cx,
      y: top + 100,
      text: patient.englishName,
      sizePt: 30,
      minSizePt: 14,
      maxWidth: w - 2 * m - 6,
      font: 'serif-bold',
      align: 'center',
      color: INK,
    });
  }
  // 4. Accessories of the patient's chair (right-aligned, clear of the logo).
  const logoBox = { x: m, y: top + h - m - 26, w: 48, h: 26 };
  if (patient.accessories.length > 0) {
    items.push({
      kind: 'text',
      x: w - m,
      y: top + h - m - 12,
      text: `ציוד נלווה: ${patient.accessories.join(', ')}`,
      sizePt: 16,
      minSizePt: 10,
      maxWidth: w - 2 * m - logoBox.w - 6,
      font: 'sans',
      align: 'right',
      color: INK,
    });
  }
  // 5. The logo, bottom left.
  if (style.logo) items.push({ kind: 'image', ...logoBox, href: style.logo, fit: 'contain', align: 'left' });
  return items;
}

/** Two labels per A4 page, one above the other, with a dashed cut line between them. */
export function layoutNameLabels(patients: NameLabelPatient[], style: NameLabelStyle): LabelPage[] {
  const pages: LabelPage[] = [];
  patients.forEach((patient, i) => {
    const pageIndex = Math.floor(i / 2);
    if (!pages[pageIndex]) {
      pages[pageIndex] = {
        widthMm: NAME_LABEL.pageWidthMm,
        heightMm: NAME_LABEL.pageHeightMm,
        items: [],
      };
    }
    pages[pageIndex].items.push(...nameLabelItems(patient, style, (i % 2) * NAME_LABEL.labelHeightMm));
  });
  // The cut line goes on top of everything (also over a background picture).
  for (const page of pages) {
    page.items.push({ kind: 'line', x1: 0, y1: NAME_LABEL.labelHeightMm, x2: NAME_LABEL.pageWidthMm, y2: NAME_LABEL.labelHeightMm, color: CUT, lineWidthMm: 0.3, dashMm: [3, 2] });
  }
  return pages;
}
