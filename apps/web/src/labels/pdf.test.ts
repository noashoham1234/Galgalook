// @vitest-environment node
import { readFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { describe, expect, it } from 'vitest';
import { layoutQrLabels, qrTemplateById } from './qrLabels.ts';
import { renderLabelPdf, type LabelFonts } from './pdf.ts';

const font = (weight: number) => new Uint8Array(readFileSync(new URL(`../assets/fonts/heebo-hebrew-${weight}.ttf`, import.meta.url)));
const fonts: LabelFonts = { hebrewRegular: font(400), hebrewBold: font(700) };

const labels = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    assetCode: `WC-${String(i + 1).padStart(6, '0')}`,
    link: `https://galgalook.example/c/${String(i + 1).padStart(22, 'Q')}`,
  }));

const text = (pdf: ArrayBuffer) => Buffer.from(pdf).toString('latin1');
const pageCount = (pdf: ArrayBuffer) => (text(pdf).match(/\/Type \/Page\b/g) ?? []).length;

describe('label PDF', () => {
  it('is a real PDF with one A4 page per six labels, and embeds the Hebrew font', async () => {
    const pdf = await renderLabelPdf(layoutQrLabels(labels(13), qrTemplateById('a4-6')), fonts, 'GalgaLook QR labels');
    const raw = text(pdf);
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(pageCount(pdf)).toBe(3);
    // A4 in points: 595.28 × 841.89.
    expect(raw).toMatch(/\/MediaBox \[0 0 595\.2\d+ 841\.8\d+\]/);
    expect(raw).toContain('/FontFile2');
    expect(raw).toContain('/Helvetica-Bold');
  });

  it('jsPDF does not reorder text that is already in visual order', () => {
    // The options pdf.ts passes with every text: visual in, visual out, left to right.
    const Engine = (jsPDF as unknown as { __bidiEngine__: new (o: object) => { doBidiReorder(t: string): string } }).__bidiEngine__;
    const visual = 'קולגלג WC-000005';
    expect(new Engine({ isInputVisual: true, isOutputVisual: true, isInputRtl: false, isOutputRtl: false }).doBidiReorder(visual)).toBe(visual);
    // jsPDF's default would change it – the reason pdf.ts sets the options.
    expect(new Engine({ isInputVisual: true }).doBidiReorder(visual)).not.toBe(visual);
  });
});
