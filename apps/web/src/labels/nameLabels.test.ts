// @vitest-environment node
import type { NameLabelPatient } from '@galgalook/shared';
import { describe, expect, it } from 'vitest';
import { layoutNameLabels, NAME_LABEL } from './nameLabels.ts';
import type { PageItem } from './types.ts';

/** Fictional patients only. */
const patient = (n: number, over: Partial<NameLabelPatient> = {}): NameLabelPatient => ({
  id: `p${n}`,
  displayName: `הדגמה מטופל/ת ${n}`,
  departmentName: 'ספיר',
  englishName: `HADGAMA PATIENT ${n}`,
  accessories: ['כרית ויסקואלסטית'],
  ...over,
});
const style = { logo: 'data:image/png;base64,AAAA', background: null, stripColor: '#a9b7a0', departmentColor: '#8b1a1a' };
const texts = (items: PageItem[]) => items.filter((i): i is Extract<PageItem, { kind: 'text' }> => i.kind === 'text');

describe('patient name labels', () => {
  it('two A5-landscape labels per A4 page, with a dashed cut line between them', () => {
    const pages = layoutNameLabels([patient(1), patient(2), patient(3)], style);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toMatchObject({ widthMm: 210, heightMm: 297 });
    const cut = pages[0]!.items.filter((i) => i.kind === 'line');
    expect(cut).toEqual([expect.objectContaining({ y1: 148.5, y2: 148.5, x1: 0, x2: 210, dashMm: [3, 2] })]);
    expect(texts(pages[1]!.items).map((t) => t.text)).toContain('הדגמה מטופל/ת 3');
  });

  it('top to bottom: strip + white box with "מחלקת X" in the department color, Hebrew name, English name, accessories; logo bottom left', () => {
    const [page] = layoutNameLabels([patient(1)], style);
    const items = page!.items;
    const [strip, box] = items.filter((i): i is Extract<PageItem, { kind: 'rect' }> => i.kind === 'rect');
    expect(strip).toMatchObject({ fill: '#a9b7a0' });
    expect(box).toMatchObject({ fill: '#ffffff', stroke: expect.any(String) });
    const [dept, hebrew, english, accessories] = texts(items);
    expect(dept).toMatchObject({ text: 'מחלקת ספיר', color: '#8b1a1a', align: 'center' });
    expect(hebrew).toMatchObject({ text: 'הדגמה מטופל/ת 1', align: 'center' });
    expect(hebrew!.sizePt).toBeGreaterThanOrEqual(48);
    expect(english).toMatchObject({ text: 'HADGAMA PATIENT 1', font: 'serif-bold' });
    expect(accessories).toMatchObject({ text: 'ציוד נלווה: כרית ויסקואלסטית', align: 'right' });
    expect(dept!.y).toBeLessThan(hebrew!.y);
    expect(hebrew!.y).toBeLessThan(english!.y);
    expect(english!.y).toBeLessThan(accessories!.y);
    const logo = items.find((i) => i.kind === 'image');
    expect(logo).toMatchObject({ x: NAME_LABEL.marginMm, fit: 'contain', align: 'left' });
  });

  it('leaves out the English line, the accessories line, the logo and the background when there are none', () => {
    const [page] = layoutNameLabels([patient(1, { englishName: null, accessories: [] })], { ...style, logo: null });
    expect(texts(page!.items).map((t) => t.text)).toEqual(['מחלקת ספיר', 'הדגמה מטופל/ת 1']);
    expect(page!.items.some((i) => i.kind === 'image')).toBe(false);
  });

  it('a background picture is printed semi-transparent behind the label', () => {
    const [page] = layoutNameLabels([patient(1)], { ...style, background: 'data:image/jpeg;base64,BBBB' });
    const bg = page!.items[0]!;
    expect(bg).toMatchObject({ kind: 'image', fit: 'cover', x: 0, y: 0, w: 210, h: 148.5 });
    expect((bg as { opacity: number }).opacity).toBeLessThanOrEqual(0.3);
  });

  it('everything important stays inside the safe margin of its label; long text may shrink to fit', () => {
    const pages = layoutNameLabels([patient(1), patient(2)], style);
    const m = NAME_LABEL.marginMm;
    for (const [i, top] of [0, NAME_LABEL.labelHeightMm].entries()) {
      const mine = texts(pages[0]!.items).filter((t) => t.y > top && t.y < top + NAME_LABEL.labelHeightMm);
      expect(mine).toHaveLength(4);
      for (const t of mine) {
        expect(t.y, `label ${i + 1}: ${t.text}`).toBeLessThanOrEqual(top + NAME_LABEL.labelHeightMm - m);
        expect(t.y - (t.sizePt * 25.4) / 72).toBeGreaterThanOrEqual(top + m);
        expect(t.maxWidth).toBeLessThanOrEqual(210 - 2 * m);
      }
    }
  });
});
