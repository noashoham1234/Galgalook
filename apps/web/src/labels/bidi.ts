/**
 * Minimal right-to-left text ordering for printed labels.
 *
 * A PDF draws characters left to right, so Hebrew must be given in "visual"
 * order. Labels hold short lines whose main direction is Hebrew (names,
 * departments, "ציוד נלווה: …") that may contain Latin words or numbers
 * ("TIS", "WC-000005", "45X40"). This implements the part of the Unicode
 * bidi algorithm those lines need: runs of Hebrew / Latin+digits, neutral
 * characters (spaces, punctuation) joining their neighbours when both sides
 * agree and the paragraph direction otherwise, and mirrored brackets.
 */

export interface VisualRun {
  /** Characters already in left-to-right drawing order. */
  text: string;
  rtl: boolean;
}

type Strength = 'rtl' | 'ltr' | 'neutral';

const HEBREW = /[֐-׿יִ-ﭏ]/;
const STRONG_LTR = /[A-Za-z0-9À-ɏ]/;
const MIRROR: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<' };

export const isHebrewChar = (ch: string) => HEBREW.test(ch);

function strength(ch: string): Strength {
  if (HEBREW.test(ch)) return 'rtl';
  if (STRONG_LTR.test(ch)) return 'ltr';
  return 'neutral';
}

/**
 * Splits a logical-order line into runs in drawing order (left to right).
 * `baseRtl` is the paragraph direction (true for Hebrew labels).
 */
export function visualRuns(text: string, baseRtl = true): VisualRun[] {
  const chars = [...text];
  const kinds = chars.map(strength);

  // Resolve neutrals: same direction on both sides → that direction, else the base.
  const resolved: Array<'rtl' | 'ltr'> = kinds.map((k) => (k === 'neutral' ? (baseRtl ? 'rtl' : 'ltr') : k));
  for (let i = 0; i < chars.length; i++) {
    if (kinds[i] !== 'neutral') continue;
    let j = i;
    while (j < chars.length && kinds[j] === 'neutral') j++;
    const before = i > 0 ? kinds[i - 1] : null;
    const after = j < chars.length ? kinds[j] : null;
    const dir = before && after && before === after ? before : baseRtl ? 'rtl' : 'ltr';
    for (let k = i; k < j; k++) resolved[k] = dir as 'rtl' | 'ltr';
    i = j - 1;
  }

  // Group into logical runs.
  const logical: VisualRun[] = [];
  chars.forEach((ch, i) => {
    const rtl = resolved[i] === 'rtl';
    const last = logical[logical.length - 1];
    if (last && last.rtl === rtl) last.text += ch;
    else logical.push({ text: ch, rtl });
  });

  // Right-to-left characters are drawn reversed (brackets mirrored); with an RTL
  // paragraph the runs themselves are drawn from the end of the line.
  const runs = logical.map((r) => (r.rtl ? { rtl: true, text: [...r.text].reverse().map((c) => MIRROR[c] ?? c).join('') } : r));
  return baseRtl ? runs.reverse() : runs;
}

/** The whole line in drawing order (for tests and simple uses). */
export function toVisual(text: string, baseRtl = true): string {
  return visualRuns(text, baseRtl)
    .map((r) => r.text)
    .join('');
}
