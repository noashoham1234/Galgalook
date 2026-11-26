import type { InstitutionSettings, NameLabelPatient } from '@galgalook/shared';
import type { LabelPage, PageItem } from './types.ts';

/**
 * Patient name label (from the institution's sample, decided 2026-11-25/26):
 * designed as A5 landscape (210 × 148.5 mm) and printed SMALLER, same
 * proportions (180 × 127.3 mm), two per A4 portrait page with wide white
 * margins around and between them, each inside a dashed cut frame. Printed
 * in color and slipped into a plastic sleeve or laminated.
 *
 * Top to bottom: a colored strip with a white, outlined box holding
 * "מחלקת X"; the Hebrew name, very large; the English name in capitals
 * (serif); a smaller right-aligned "ציוד נלווה: …"; the logo bottom left.
 * An optional background picture is printed semi-transparent behind it all.
 */

export const NAME_LABEL = {
  pageWidthMm: 210,
  pageHeightMm: 297,
  /** The design size (A5 landscape); everything below is in these units. */
  designWidthMm: 210,
  labelHeightMm: 148.5,
  /** Printed size: narrower by the white margins, same proportions. */
  printedWidthMm: 180,
  /** White space between the two labels. */
  gapMm: 16,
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

/** Moves and scales items drawn in design units (text sizes and widths too). */
export function placeItems(items: PageItem[], scale: number, dx: number, dy: number): PageItem[] {
  const X = (v: number) => dx + v * scale;
  const Y = (v: number) => dy + v * scale;
  return items.map((it): PageItem => {
    switch (it.kind) {
      case 'rect':
        return { ...it, x: X(it.x), y: Y(it.y), w: it.w * scale, h: it.h * scale, lineWidthMm: it.lineWidthMm && it.lineWidthMm * scale };
      case 'image':
        return { ...it, x: X(it.x), y: Y(it.y), w: it.w * scale, h: it.h * scale };
      case 'text':
        return {
          ...it,
          x: X(it.x),
          y: Y(it.y),
          sizePt: it.sizePt * scale,
          minSizePt: it.minSizePt && it.minSizePt * scale,
          maxWidth: it.maxWidth && it.maxWidth * scale,
        };
      case 'line':
        return { ...it, x1: X(it.x1), y1: Y(it.y1), x2: X(it.x2), y2: Y(it.y2) };
      case 'circle':
        return { ...it, cx: X(it.cx), cy: Y(it.cy), r: it.r * scale };
      case 'qr':
        return { ...it, x: X(it.x), y: Y(it.y), size: it.size * scale };
    }
  });
}

/** Where the label number 0 / 1 of a page is printed (mm) and its size. */
export function nameLabelFrame(slot: number): { x: number; y: number; w: number; h: number; scale: number } {
  const scale = NAME_LABEL.printedWidthMm / NAME_LABEL.designWidthMm;
  const w = NAME_LABEL.printedWidthMm;
  const h = NAME_LABEL.labelHeightMm * scale;
  const top = (NAME_LABEL.pageHeightMm - 2 * h - NAME_LABEL.gapMm) / 2;
  return { x: (NAME_LABEL.pageWidthMm - w) / 2, y: top + slot * (h + NAME_LABEL.gapMm), w, h, scale };
}

/** Two labels per A4 page, one above the other, white margins around them, a dashed cut frame around each. */
export function layoutNameLabels(patients: NameLabelPatient[], style: NameLabelStyle): LabelPage[] {
  const pages: LabelPage[] = [];
  patients.forEach((patient, i) => {
    const pageIndex = Math.floor(i / 2);
    pages[pageIndex] ??= { widthMm: NAME_LABEL.pageWidthMm, heightMm: NAME_LABEL.pageHeightMm, items: [] };
    const f = nameLabelFrame(i % 2);
    const cut = { color: CUT, lineWidthMm: 0.3, dashMm: [3, 2] as [number, number] };
    pages[pageIndex].items.push(
      ...placeItems(nameLabelItems(patient, style, 0), f.scale, f.x, f.y),
      // The cut frame goes on top of everything (also over a background picture).
      { kind: 'line', x1: f.x, y1: f.y, x2: f.x + f.w, y2: f.y, ...cut },
      { kind: 'line', x1: f.x, y1: f.y + f.h, x2: f.x + f.w, y2: f.y + f.h, ...cut },
      { kind: 'line', x1: f.x, y1: f.y, x2: f.x, y2: f.y + f.h, ...cut },
      { kind: 'line', x1: f.x + f.w, y1: f.y, x2: f.x + f.w, y2: f.y + f.h, ...cut },
    );
  });
  return pages;
}
