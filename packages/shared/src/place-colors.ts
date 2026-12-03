import { z } from 'zod';

/**
 * Colors of departments and storage rooms (user decision 2026-11-25): every
 * department has the color of its gemstone (אבני החושן), every storage room a
 * neutral color of its own. The color is a field of the place (on its
 * location), chosen from this palette; a new place gets the first free one.
 */
export interface PlaceColor {
  hex: string;
  /** Hebrew name shown in the color picker. */
  name: string;
  kind: 'department' | 'storage';
}

export const PLACE_COLOR_PALETTE: readonly PlaceColor[] = [
  // The ten gemstones, in department order.
  { hex: '#c62828', name: 'אדום (אודם)', kind: 'department' },
  { hex: '#7b1fa2', name: 'סגול (אחלמה)', kind: 'department' },
  { hex: '#1fb5ad', name: 'טורקיז (לשם)', kind: 'department' },
  { hex: '#1e8449', name: 'ירוק אזמרגד (ברקת)', kind: 'department' },
  { hex: '#cfd8dc', name: 'כסוף (יהלום)', kind: 'department' },
  { hex: '#81d4fa', name: 'תכלת (תרשיש)', kind: 'department' },
  { hex: '#1a3d9e', name: 'כחול עמוק (ספיר)', kind: 'department' },
  { hex: '#f39c12', name: 'כתום ענבר (ענבר)', kind: 'department' },
  { hex: '#f6c445', name: 'צהוב זהב (טופז)', kind: 'department' },
  { hex: '#37404a', name: 'אפור כהה (שוהם)', kind: 'department' },
  // More colors for new departments.
  { hex: '#c2185b', name: 'ורוד', kind: 'department' },
  { hex: '#7f8f2e', name: 'ירוק זית', kind: 'department' },
  { hex: '#7a1f3d', name: 'בורדו', kind: 'department' },
  // Neutral colors for storage rooms.
  { hex: '#6d4c41', name: 'חום אגוז', kind: 'storage' },
  { hex: '#a8a29e', name: 'אבן', kind: 'storage' },
  { hex: '#e3d5bc', name: 'חול', kind: 'storage' },
  { hex: '#8d7f73', name: 'טאופ', kind: 'storage' },
  { hex: '#c2b8a3', name: 'חאקי בהיר', kind: 'storage' },
];

/** Starting colors of the real places (by name). */
export const INITIAL_PLACE_COLORS: Record<string, string> = {
  אודם: '#c62828',
  אחלמה: '#7b1fa2',
  לשם: '#1fb5ad',
  ברקת: '#1e8449',
  יהלום: '#cfd8dc',
  תרשיש: '#81d4fa',
  ספיר: '#1a3d9e',
  ענבר: '#f39c12',
  טופז: '#f6c445',
  שוהם: '#37404a',
  'מחסן פיזיותרפיה': '#6d4c41',
  'מחסן מבואה': '#a8a29e',
  'מחסן קומת כניסה': '#e3d5bc',
};

/** The first palette color of that kind not used yet (else the first of that kind). */
export function defaultPlaceColor(kind: PlaceColor['kind'], used: Iterable<string>): string {
  const taken = new Set([...used].map((c) => c.toLowerCase()));
  const options = PLACE_COLOR_PALETTE.filter((c) => c.kind === kind);
  return (options.find((c) => !taken.has(c.hex)) ?? options[0]!).hex;
}

export const placeColorSchema = z
  .string({ error: 'יש לבחור צבע מהרשימה' })
  .transform((v) => v.toLowerCase())
  .refine((v) => PLACE_COLOR_PALETTE.some((c) => c.hex === v), { error: 'יש לבחור צבע מהרשימה' });

/** Dark text used on light place colors (navy-950). */
export const DARK_TEXT = '#0b1a2e';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG contrast ratio of two colors (1–21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/**
 * The place color as text on WHITE (the white "הוספת מטופל/ת" button inside the banner, after the
 * 4R review): the color itself when it reads (≥ 4.5:1), otherwise the same hue darkened step by
 * step until it does (a light color such as תרשיש or יהלום).
 */
export function placeInkOnWhite(color: string): string {
  const channels = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  for (let keep = 1; keep > 0; keep -= 0.05) {
    const hex = `#${channels.map((c) => Math.round(c * keep).toString(16).padStart(2, '0')).join('')}`;
    if (contrastRatio(hex, '#ffffff') >= 4.5) return hex;
  }
  return DARK_TEXT;
}

/** White or dark text on a place color – whichever reads better. */
export function placeTextColor(background: string): string {
  return contrastRatio(background, '#ffffff') >= contrastRatio(background, DARK_TEXT) ? '#ffffff' : DARK_TEXT;
}
