/**
 * A printable page described as plain data (all sizes in millimetres, text
 * sizes in points). The same pages are drawn as the on-screen preview and as
 * the printed pages (SVG, see PagePreview), so what is previewed is what prints.
 */

/** sans = Heebo (the app font); serif = Times-like (English names on the name label). */
export type FontRole = 'sans' | 'sans-bold' | 'serif-bold';

export type PageItem =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; lineWidthMm?: number }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; lineWidthMm: number; dashMm?: [number, number] }
  | { kind: 'circle'; cx: number; cy: number; r: number; color: string; lineWidthMm: number }
  /** A square QR code (quiet zone included) of `value`, white background. */
  | { kind: 'qr'; x: number; y: number; size: number; value: string }
  /** A picture (data URL) fitted into the box: "contain" keeps all of it, "cover" fills the box. */
  | { kind: 'image'; x: number; y: number; w: number; h: number; href: string; fit: 'contain' | 'cover'; opacity?: number; align?: 'left' | 'center' }
  /**
   * One line of text. `y` is the baseline; `x` is the left edge, centre or
   * right edge by `align`. Shrinks (down to `minSizePt`) to fit `maxWidth`.
   */
  | {
      kind: 'text';
      x: number;
      y: number;
      text: string;
      sizePt: number;
      minSizePt?: number;
      maxWidth?: number;
      font: FontRole;
      align: 'left' | 'center' | 'right';
      color: string;
    };

export interface LabelPage {
  widthMm: number;
  heightMm: number;
  items: PageItem[];
}

export const MM_PER_PT = 25.4 / 72;
