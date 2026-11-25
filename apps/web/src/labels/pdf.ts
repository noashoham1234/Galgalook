import type { jsPDF as JsPdf } from 'jspdf';
import { qrMatrix } from '../lib/qrMatrix.ts';
import { isHebrewChar, visualRuns } from './bidi.ts';
import type { FontRole, LabelPage, PageItem } from './types.ts';

/**
 * Draws label pages into a real vector PDF (jsPDF): QR codes are filled
 * rectangles, text is real text with embedded fonts. Printed at 100% scale
 * the sizes are exact (millimetres).
 *
 * Fonts: Hebrew letters use Heebo (embedded, SIL OFL); everything else uses
 * the standard PDF fonts Helvetica / Times. Text is given in visual order
 * (see bidi.ts) and jsPDF's own reordering is switched off.
 */

export interface LabelFonts {
  /** Heebo Hebrew subset, TrueType. */
  hebrewRegular: Uint8Array;
  hebrewBold: Uint8Array;
}

const QUIET_ZONE = 4;
/** Visual input and output, left to right: jsPDF must not reorder our text. */
const NO_REORDER = { isInputVisual: true, isOutputVisual: true, isInputRtl: false, isOutputRtl: false };

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

interface Segment {
  text: string;
  font: [name: string, style: string];
}

/** Hebrew letters in Heebo, the rest in the standard font of the role. */
function segments(text: string, role: FontRole): Segment[] {
  const latin: [string, string] = role === 'serif-bold' ? ['times', 'bold'] : ['helvetica', role === 'sans-bold' ? 'bold' : 'normal'];
  const hebrew: [string, string] = ['Heebo', role === 'sans' ? 'normal' : 'bold'];
  const out: Segment[] = [];
  for (const run of visualRuns(text)) {
    for (const ch of run.text) {
      const font = isHebrewChar(ch) ? hebrew : latin;
      const last = out[out.length - 1];
      if (last && last.font === font) last.text += ch;
      else out.push({ text: ch, font });
    }
  }
  return out;
}

function lineWidth(doc: JsPdf, segs: Segment[], sizePt: number): number {
  doc.setFontSize(sizePt);
  return segs.reduce((sum, s) => {
    doc.setFont(s.font[0], s.font[1]);
    return sum + doc.getTextWidth(s.text);
  }, 0);
}

function drawText(doc: JsPdf, item: Extract<PageItem, { kind: 'text' }>) {
  const segs = segments(item.text, item.font);
  let size = item.sizePt;
  let width = lineWidth(doc, segs, size);
  if (item.maxWidth) {
    const min = item.minSizePt ?? size;
    while (width > item.maxWidth && size > min) {
      size = Math.max(min, size - 0.5);
      width = lineWidth(doc, segs, size);
    }
  }
  let x = item.align === 'center' ? item.x - width / 2 : item.align === 'right' ? item.x - width : item.x;
  doc.setFontSize(size);
  doc.setTextColor(item.color);
  for (const s of segs) {
    doc.setFont(s.font[0], s.font[1]);
    doc.text(s.text, x, item.y, { baseline: 'alphabetic', ...NO_REORDER } as Parameters<JsPdf['text']>[3]);
    x += doc.getTextWidth(s.text);
  }
}

function drawQr(doc: JsPdf, item: Extract<PageItem, { kind: 'qr' }>) {
  const matrix = qrMatrix(item.value);
  const cell = item.size / (matrix.size + QUIET_ZONE * 2);
  doc.setFillColor('#ffffff');
  doc.rect(item.x, item.y, item.size, item.size, 'F');
  doc.setFillColor('#000000');
  // All dark modules as ONE filled path: separate rectangles show thin white
  // seams between rows in some viewers and printer drivers.
  for (let row = 0; row < matrix.size; row++) {
    let col = 0;
    while (col < matrix.size) {
      if (!matrix.isDark(row, col)) {
        col++;
        continue;
      }
      const start = col;
      while (col < matrix.size && matrix.isDark(row, col)) col++;
      const x0 = item.x + (start + QUIET_ZONE) * cell;
      const x1 = item.x + (col + QUIET_ZONE) * cell;
      const y0 = item.y + (row + QUIET_ZONE) * cell;
      doc.moveTo(x0, y0).lineTo(x1, y0).lineTo(x1, y0 + cell).lineTo(x0, y0 + cell).close();
    }
  }
  doc.fill();
}

function drawItem(doc: JsPdf, item: PageItem) {
  switch (item.kind) {
    case 'rect':
      if (item.fill) doc.setFillColor(item.fill);
      if (item.stroke) {
        doc.setDrawColor(item.stroke);
        doc.setLineWidth(item.lineWidthMm ?? 0.3);
      }
      doc.rect(item.x, item.y, item.w, item.h, item.fill && item.stroke ? 'FD' : item.fill ? 'F' : 'S');
      break;
    case 'line':
      doc.setDrawColor(item.color);
      doc.setLineWidth(item.lineWidthMm);
      doc.setLineDashPattern(item.dashMm ?? [], 0);
      doc.line(item.x1, item.y1, item.x2, item.y2);
      doc.setLineDashPattern([], 0);
      break;
    case 'circle':
      doc.setDrawColor(item.color);
      doc.setLineWidth(item.lineWidthMm);
      doc.circle(item.cx, item.cy, item.r, 'S');
      break;
    case 'qr':
      drawQr(doc, item);
      break;
    case 'text':
      drawText(doc, item);
      break;
  }
}

/** Builds the PDF (A4 or the template page size, portrait). */
export async function renderLabelPdf(pages: LabelPage[], fonts: LabelFonts, title: string): Promise<ArrayBuffer> {
  const { jsPDF } = await import('jspdf');
  const first = pages[0] ?? { widthMm: 210, heightMm: 297 };
  const doc = new jsPDF({ unit: 'mm', format: [first.widthMm, first.heightMm], orientation: 'portrait', compress: true });
  doc.setProperties({ title, creator: 'GalgaLook' });
  doc.addFileToVFS('heebo-hebrew-400.ttf', toBase64(fonts.hebrewRegular));
  doc.addFont('heebo-hebrew-400.ttf', 'Heebo', 'normal');
  doc.addFileToVFS('heebo-hebrew-700.ttf', toBase64(fonts.hebrewBold));
  doc.addFont('heebo-hebrew-700.ttf', 'Heebo', 'bold');
  pages.forEach((page, i) => {
    if (i > 0) doc.addPage([page.widthMm, page.heightMm], 'portrait');
    for (const item of page.items) drawItem(doc, item);
  });
  return doc.output('arraybuffer');
}
