import { MM_PER_PT, type LabelPage, type PageItem } from './types.ts';

/**
 * QR label sheet templates. A template is data only, so another sheet (a
 * commercial sticker sheet, a different size, a cable-tie hole mark) is added
 * here without touching the layout code.
 */
export interface QrLabelTemplate {
  id: string;
  /** Hebrew name shown in the template picker. */
  name: string;
  description: string;
  pageWidthMm: number;
  pageHeightMm: number;
  columns: number;
  rows: number;
  /** Page edge → first label (printers cannot print to the very edge). */
  marginMm: number;
  /** Space between labels; 0 = neighbours share one cut line. */
  gapMm: number;
  /** Dashed lines around every label, for cutting. */
  cutLines: boolean;
  /** Mark a hole for a cable tie at the top of each label (laminated tag). */
  tieHole: boolean;
  /** Safe area inside each label: nothing is drawn closer to the edge. */
  paddingMm: number;
  /** "גלגלוק" at the top. */
  titleSizePt: number;
  /** The chair code under the QR (shrinks to fit the label width if needed). */
  codeSizePt: number;
}

export const QR_LABEL_TEMPLATES: QrLabelTemplate[] = [
  {
    id: 'a4-6',
    name: 'A4 – 6 מדבקות בעמוד (2 × 3)',
    description: 'נייר A4 רגיל או נייר מדבקה, עם קווי חיתוך. מתאים גם לשלט מנוילן.',
    pageWidthMm: 210,
    pageHeightMm: 297,
    columns: 2,
    rows: 3,
    marginMm: 10,
    gapMm: 0,
    cutLines: true,
    tieHole: false,
    paddingMm: 7,
    titleSizePt: 16,
    codeSizePt: 24,
  },
  {
    id: 'a4-12',
    name: 'A4 – 12 מדבקות בעמוד (3 × 4)',
    description: 'מדבקות קטנות יותר (כ-6.3 × 6.9 ס"מ), עם קווי חיתוך. קוד ה-QR כ-4 ס"מ – נסרק בנוחות.',
    pageWidthMm: 210,
    pageHeightMm: 297,
    columns: 3,
    rows: 4,
    marginMm: 10,
    gapMm: 0,
    cutLines: true,
    tieHole: false,
    paddingMm: 5,
    titleSizePt: 12,
    codeSizePt: 18,
  },
];

export const DEFAULT_QR_TEMPLATE_ID = 'a4-6';

export function qrTemplateById(id: string | null | undefined): QrLabelTemplate {
  return QR_LABEL_TEMPLATES.find((t) => t.id === id) ?? QR_LABEL_TEMPLATES[0]!;
}

export const labelsPerPage = (t: QrLabelTemplate) => t.columns * t.rows;

export interface QrLabelData {
  assetCode: string;
  /** The full link encoded in the QR (https://<site>/c/<token>). */
  link: string;
}

export interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Position of label number `index` (0-based, row by row, right to left like Hebrew reading). */
export function cellAt(t: QrLabelTemplate, index: number): Cell {
  const w = (t.pageWidthMm - 2 * t.marginMm - (t.columns - 1) * t.gapMm) / t.columns;
  const h = (t.pageHeightMm - 2 * t.marginMm - (t.rows - 1) * t.gapMm) / t.rows;
  const row = Math.floor(index / t.columns);
  const colFromRight = index % t.columns;
  const col = t.columns - 1 - colFromRight;
  return { x: t.marginMm + col * (w + t.gapMm), y: t.marginMm + row * (h + t.gapMm), w, h };
}

const NAVY = '#1b3354';
const CUT = '#9aa5b4';

/** Everything inside one label: app name, QR code, chair code (and a tie-hole mark). */
export function qrLabelItems(t: QrLabelTemplate, cell: Cell, label: QrLabelData): PageItem[] {
  const p = t.paddingMm;
  const titleMm = t.titleSizePt * MM_PER_PT;
  const codeMm = t.codeSizePt * MM_PER_PT;
  const titleBlock = titleMm * 1.6; // space reserved for the app name
  const codeBlock = codeMm * 1.4; // space reserved for the chair code
  const holeBlock = t.tieHole ? 7 : 0;
  const qrSize = Math.min(cell.w - 2 * p, cell.h - 2 * p - titleBlock - codeBlock - holeBlock - 4);
  const cx = cell.x + cell.w / 2;
  const top = cell.y + p + holeBlock;
  const items: PageItem[] = [];
  if (t.tieHole) items.push({ kind: 'circle', cx, cy: cell.y + p + 2.5, r: 2.5, color: CUT, lineWidthMm: 0.3 });
  items.push(
    { kind: 'text', x: cx, y: top + titleMm * 1.07, text: 'גלגלוק', sizePt: t.titleSizePt, font: 'sans-bold', align: 'center', color: NAVY },
    { kind: 'qr', x: cx - qrSize / 2, y: top + titleBlock + 2, size: qrSize, value: label.link },
    {
      kind: 'text',
      x: cx,
      y: cell.y + cell.h - p - codeMm * 0.25,
      text: label.assetCode,
      sizePt: t.codeSizePt,
      minSizePt: 12,
      maxWidth: cell.w - 2 * p,
      font: 'sans-bold',
      align: 'center',
      color: '#000000',
    },
  );
  return items;
}

/** Lays out the labels on pages, always from the first place of the first sheet. */
export function layoutQrLabels(labels: QrLabelData[], t: QrLabelTemplate): LabelPage[] {
  const perPage = labelsPerPage(t);
  const pages: LabelPage[] = [];
  labels.forEach((label, slot) => {
    const pageIndex = Math.floor(slot / perPage);
    if (!pages[pageIndex]) pages[pageIndex] = { widthMm: t.pageWidthMm, heightMm: t.pageHeightMm, items: t.cutLines ? cutLines(t) : [] };
    pages[pageIndex].items.push(...qrLabelItems(t, cellAt(t, slot % perPage), label));
  });
  return pages;
}

/** Dashed cut lines around every label position. */
export function cutLines(t: QrLabelTemplate): PageItem[] {
  const lines: PageItem[] = [];
  const style = { color: CUT, lineWidthMm: 0.2, dashMm: [2, 1.5] as [number, number] };
  for (let i = 0; i < labelsPerPage(t); i++) {
    const c = cellAt(t, i);
    lines.push(
      { kind: 'line', x1: c.x, y1: c.y, x2: c.x + c.w, y2: c.y, ...style },
      { kind: 'line', x1: c.x, y1: c.y + c.h, x2: c.x + c.w, y2: c.y + c.h, ...style },
      { kind: 'line', x1: c.x, y1: c.y, x2: c.x, y2: c.y + c.h, ...style },
      { kind: 'line', x1: c.x + c.w, y1: c.y, x2: c.x + c.w, y2: c.y + c.h, ...style },
    );
  }
  // Shared edges would be drawn twice: keep one of each.
  const seen = new Set<string>();
  return lines.filter((l) => {
    if (l.kind !== 'line') return true;
    const key = [l.x1, l.y1, l.x2, l.y2].map((v) => v.toFixed(2)).join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
