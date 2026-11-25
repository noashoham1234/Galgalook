// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cellAt, DEFAULT_QR_TEMPLATE_ID, labelsPerPage, layoutQrLabels, QR_LABEL_TEMPLATES, qrTemplateById, type QrLabelData } from './qrLabels.ts';
import { decodeQrItem } from './testing/decodeQr.ts';
import type { PageItem } from './types.ts';

const labels = (n: number): QrLabelData[] =>
  Array.from({ length: n }, (_, i) => ({
    assetCode: `WC-${String(i + 1).padStart(6, '0')}`,
    // A realistic production link length.
    link: `https://galgalook.example.org/c/${String(i + 1).padStart(22, 'T')}`,
  }));
const qrs = (items: PageItem[]) => items.filter((i): i is Extract<PageItem, { kind: 'qr' }> => i.kind === 'qr');
const texts = (items: PageItem[]) => items.filter((i): i is Extract<PageItem, { kind: 'text' }> => i.kind === 'text');

describe('QR label templates', () => {
  it('two templates: 6 per page (default) and 12 per page', () => {
    expect(QR_LABEL_TEMPLATES.map((t) => [t.id, labelsPerPage(t)])).toEqual([
      ['a4-6', 6],
      ['a4-12', 12],
    ]);
    expect(qrTemplateById(undefined).id).toBe(DEFAULT_QR_TEMPLATE_ID);
    expect(qrTemplateById('nope').id).toBe('a4-6');
  });

  it('6 per page: six labels fill one A4 page; seven need two; first label top right', () => {
    const t = qrTemplateById('a4-6');
    expect(layoutQrLabels(labels(6), t)).toHaveLength(1);
    const pages = layoutQrLabels(labels(7), t);
    expect(pages.map((p) => qrs(p.items).length)).toEqual([6, 1]);
    expect(pages[0]).toMatchObject({ widthMm: 210, heightMm: 297 });
    expect(cellAt(t, 0)).toMatchObject({ x: 105, y: 10, w: 95 });
    expect(cellAt(t, 1)).toMatchObject({ x: 10, y: 10 });
  });

  it('12 per page: 3 × 4, the QR still at least 3.5 cm and the chair code at least 16 pt', () => {
    const t = qrTemplateById('a4-12');
    const pages = layoutQrLabels(labels(13), t);
    expect(pages.map((p) => qrs(p.items).length)).toEqual([12, 1]);
    for (const q of qrs(pages[0]!.items)) expect(q.size).toBeGreaterThanOrEqual(35);
    const code = texts(pages[0]!.items).find((x) => x.text === 'WC-000001')!;
    expect(code.sizePt).toBeGreaterThanOrEqual(16);
  });

  for (const t of QR_LABEL_TEMPLATES) {
    it(`${t.id}: equal labels; everything stays inside the safe area of its label`, () => {
      const n = labelsPerPage(t);
      const cells = Array.from({ length: n }, (_, i) => cellAt(t, i));
      expect(new Set(cells.map((c) => `${c.w.toFixed(3)}x${c.h.toFixed(3)}`)).size).toBe(1);
      expect(cells[n - 1]!.y + cells[n - 1]!.h).toBeCloseTo(t.pageHeightMm - t.marginMm);
      const [page] = layoutQrLabels(labels(n), t);
      for (const c of cells) {
        const p = t.paddingMm;
        const inside = page!.items.filter(
          (it) => (it.kind === 'qr' || it.kind === 'text') && it.x > c.x && it.x < c.x + c.w && it.y > c.y && it.y < c.y + c.h,
        );
        expect(inside).toHaveLength(3); // app name, QR, chair code
        for (const it of inside) {
          if (it.kind === 'qr') {
            expect(it.x).toBeGreaterThanOrEqual(c.x + p);
            expect(it.x + it.size).toBeLessThanOrEqual(c.x + c.w - p);
            expect(it.y).toBeGreaterThanOrEqual(c.y + p);
            expect(it.y + it.size).toBeLessThanOrEqual(c.y + c.h - p);
          } else if (it.kind === 'text') {
            expect(it.y).toBeLessThanOrEqual(c.y + c.h - p);
            expect(it.y - (it.sizePt * 25.4) / 72).toBeGreaterThanOrEqual(c.y + p - 0.5);
          }
        }
      }
    });

    it(`${t.id}: different chairs give different, readable QR codes (decoded like a phone does)`, async () => {
      const n = labelsPerPage(t);
      const [page] = layoutQrLabels(labels(n), t);
      // 6 px per mm ≈ 150 dpi – a modest print / photo.
      const decoded = await Promise.all(qrs(page!.items).map((q) => decodeQrItem(q, 6)));
      expect(decoded.map((d) => d[0])).toEqual(labels(n).map((l) => l.link));
    });
  }

  it('dashed cut lines around every label, each edge once', () => {
    const [six] = layoutQrLabels(labels(1), qrTemplateById('a4-6'));
    // 2 × 3: 3 vertical edges × 3 rows + 4 horizontal edges × 2 columns.
    expect(six!.items.filter((i) => i.kind === 'line')).toHaveLength(17);
    const [twelve] = layoutQrLabels(labels(1), qrTemplateById('a4-12'));
    // 3 × 4: 4 vertical edges × 4 rows + 5 horizontal edges × 3 columns.
    expect(twelve!.items.filter((i) => i.kind === 'line')).toHaveLength(31);
  });
});
