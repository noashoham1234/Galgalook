import { describe, expect, it } from 'vitest';
import { INITIAL_DEPARTMENTS, INITIAL_STORAGE_ROOMS } from './catalogs.ts';
import { contrastRatio, defaultPlaceColor, INITIAL_PLACE_COLORS, PLACE_COLOR_PALETTE, placeColorSchema, placeInkOnWhite, placeTextColor } from './place-colors.ts';

describe('place colors', () => {
  it('every real department and storage room has its own color from the palette', () => {
    const names = [...INITIAL_DEPARTMENTS, ...INITIAL_STORAGE_ROOMS].map((p) => p.name);
    const colors = names.map((n) => INITIAL_PLACE_COLORS[n]);
    expect(colors.every((c) => PLACE_COLOR_PALETTE.some((p) => p.hex === c))).toBe(true);
    expect(new Set(colors).size).toBe(names.length);
    expect(new Set(PLACE_COLOR_PALETTE.map((p) => p.hex)).size).toBe(PLACE_COLOR_PALETTE.length);
  });

  it('text on every palette color is readable (WCAG AA, at least 4.5:1)', () => {
    for (const color of PLACE_COLOR_PALETTE) {
      expect(contrastRatio(color.hex, placeTextColor(color.hex)), color.name).toBeGreaterThanOrEqual(4.5);
    }
    // Light gems get dark text.
    expect(placeTextColor(INITIAL_PLACE_COLORS['יהלום']!)).not.toBe('#ffffff');
    expect(placeTextColor(INITIAL_PLACE_COLORS['טופז']!)).not.toBe('#ffffff');
    expect(placeTextColor(INITIAL_PLACE_COLORS['ספיר']!)).toBe('#ffffff');
  });

  it('a new place gets the first free color of its kind', () => {
    const departments = INITIAL_DEPARTMENTS.map((d) => INITIAL_PLACE_COLORS[d.name]!);
    expect(defaultPlaceColor('department', departments)).toBe('#c2185b');
    expect(defaultPlaceColor('storage', ['#6d4c41'])).toBe('#a8a29e');
  });

  it('accepts only palette colors', () => {
    expect(placeColorSchema.parse('#C62828')).toBe('#c62828');
    expect(placeColorSchema.safeParse('#123456').success).toBe(false);
  });

  it('placeInkOnWhite: every palette color as text on white reads (≥ 4.5:1); a dark color stays itself', () => {
    for (const { hex } of PLACE_COLOR_PALETTE) expect(contrastRatio(placeInkOnWhite(hex), '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(placeInkOnWhite('#c62828')).toBe('#c62828');
    expect(placeInkOnWhite('#cfd8dc')).not.toBe('#cfd8dc');
  });
});
