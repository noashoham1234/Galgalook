// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cellAt, DEFAULT_QR_TEMPLATE_ID, layoutQrLabels, qrTemplateById, type QrLabelData } from './qrLabels.ts';
import { decodeQrItem } from './testing/decodeQr.ts';
import type { PageItem } from './types.ts';

const template = qrTemplateById(DEFAULT_QR_TEMPLATE_ID);
const labels = (n: number): QrLabelData[] =>
  Array.from({ length: n }, (_, i) => ({
    assetCode: `WC-${String(i + 1).padStart(6, '0')}`,
    link: `https://galgalook.example/c/${String(i + 1).padStart(22, 'T')}`,
  }));
const qrs = (items: PageItem[]) => items.filter((i): i is Extract<PageItem, { kind: 'qr' }> => i.kind === 'qr');

describe('QR label sheet (default: A4, 6 per page)', () => {
  it('six labels fill one A4 page; seven need two pages', () => {
    expect(layoutQrLabels(labels(6), template)).toHaveLength(1);
    const pages = layoutQrLabels(labels(7), template);
    expect(pages).toHaveLength(2);
    expect(pages.map((p) => qrs(p.items).length)).toEqual([6, 1]);
    expect(pages[0]).toMatchObject({ widthMm: 210, heightMm: 297 });
  });

  it('labels are equal in size and fill the page inside the margins, first label top right', () => {
    const cells = Array.from({ length: 6 }, (_, i) => cellAt(template, i));
    expect(new Set(cells.map((c) => `${c.w.toFixed(3)}x${c.h.toFixed(3)}`)).size).toBe(1);
    expect(cells[0]).toMatchObject({ x: 105, y: 10, w: 95 });
    expect(cells[1]).toMatchObject({ x: 10, y: 10 });
    expect(cells[5]!.y + cells[5]!.h).toBeCloseTo(287);
  });

  it('everything of a label stays inside its safe area (nothing is cut off)', () => {
    const [page] = layoutQrLabels(labels(6), template);
    for (let i = 0; i < 6; i++) {
      const c = cellAt(template, i);
      const p = template.paddingMm;
      const inside = page!.items.filter((it) => it.kind === 'qr' || it.kind === 'text').filter((it) => {
        const x = it.kind === 'qr' ? it.x : it.x;
        const y = it.kind === 'qr' ? it.y : it.y;
        return x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h;
      });
      expect(inside).toHaveLength(3); // app name, QR, chair code
      for (const it of inside) {
        if (it.kind === 'qr') {
          expect(it.x).toBeGreaterThanOrEqual(c.x + p);
          expect(it.x + it.size).toBeLessThanOrEqual(c.x + c.w - p);
          expect(it.y).toBeGreaterThanOrEqual(c.y + p);
          expect(it.y + it.size).toBeLessThanOrEqual(c.y + c.h - p);
          expect(it.size).toBeGreaterThanOrEqual(40);
        } else if (it.kind === 'text') {
          expect(it.y).toBeLessThanOrEqual(c.y + c.h - p);
          expect(it.y - (it.sizePt * 25.4) / 72).toBeGreaterThanOrEqual(c.y + p - 0.5);
        }
      }
    }
  });

  it('"start at label N" skips used places on the first sheet', () => {
    const pages = layoutQrLabels(labels(3), template, 5);
    expect(pages).toHaveLength(2);
    expect(qrs(pages[0]!.items)).toHaveLength(2);
    const firstQr = qrs(pages[0]!.items)[0]!;
    const fifth = cellAt(template, 4);
    expect(firstQr.x).toBeGreaterThan(fifth.x);
    expect(firstQr.y).toBeGreaterThan(fifth.y);
  });

  it('has dashed cut lines around every label, each edge once', () => {
    const [page] = layoutQrLabels(labels(1), template);
    const lines = page!.items.filter((i) => i.kind === 'line');
    // 2 columns × 3 rows: 3 vertical edges × 3 rows + 4 horizontal edges × 2 columns.
    expect(lines).toHaveLength(17);
    expect(lines.every((l) => l.kind === 'line' && l.dashMm)).toBe(true);
  });

  it('six different chairs give six different, readable QR codes', async () => {
    const [page] = layoutQrLabels(labels(6), template);
    const items = qrs(page!.items);
    const decoded = await Promise.all(items.map((q) => decodeQrItem(q)));
    expect(decoded.map((d) => d[0])).toEqual(labels(6).map((l) => l.link));
    expect(new Set(decoded.map((d) => d[0])).size).toBe(6);
  });
});
