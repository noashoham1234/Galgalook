import { describe, expect, it } from 'vitest';
import { qrMatrix, qrSvgPath } from './qrMatrix.ts';

describe('qrMatrix', () => {
  it('different links give different codes; the same link always the same code', () => {
    const a = qrSvgPath(qrMatrix('https://site.example/c/AAAAAAAAAAAAAAAAAAAAAA'));
    const b = qrSvgPath(qrMatrix('https://site.example/c/BBBBBBBBBBBBBBBBBBBBBB'));
    expect(a).not.toBe(b);
    expect(qrSvgPath(qrMatrix('https://site.example/c/AAAAAAAAAAAAAAAAAAAAAA'))).toBe(a);
  });

  it('has the three finder squares in the corners (dark top-left module of each)', () => {
    const m = qrMatrix('https://site.example/c/Ab3_-xYz0123456789AbCd');
    expect(m.size).toBeGreaterThanOrEqual(21);
    for (const [r, c] of [[0, 0], [0, m.size - 7], [m.size - 7, 0]] as const) {
      expect(m.isDark(r, c)).toBe(true);
      expect(m.isDark(r + 1, c + 1)).toBe(false);
      expect(m.isDark(r + 3, c + 3)).toBe(true);
    }
  });

  it('offsets the path by the quiet zone', () => {
    const path = qrSvgPath(qrMatrix('x'), 4);
    expect(path.startsWith('M4 4h7')).toBe(true);
  });
});
