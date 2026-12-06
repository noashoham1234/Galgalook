import { describe, expect, it } from 'vitest';
import { cleanSuggestion, receiptFileSchema } from './receipt-scan.ts';

describe('cleanSuggestion', () => {
  const known = { modelIds: new Set(['m']), seatSizeIds: new Set(['s']), supplierIds: new Set(['sup']) };
  it('keeps known ids only, sane quantities / prices / dates; drops empty lines', () => {
    const cleaned = cleanSuggestion(
      {
        supplierId: 'other',
        supplierName: '  ספק  ',
        documentDate: '2026-02-30',
        documentNumber: '',
        lines: [
          { description: ' TIS ', modelId: 'm', seatSizeId: 'x', quantity: 2, unitPrice: 950.555 },
          { description: 'מיוחד', modelId: null, seatSizeId: null, quantity: 0, unitPrice: -5 },
          { description: '  ', modelId: 'zzz', seatSizeId: null, quantity: 1, unitPrice: null },
        ],
      },
      known,
    );
    expect(cleaned).toEqual({
      supplierId: null,
      supplierName: 'ספק',
      documentDate: null,
      documentNumber: null,
      lines: [
        { description: 'TIS', modelId: 'm', seatSizeId: null, quantity: 2, unitPrice: 950.56 },
        { description: 'מיוחד', modelId: null, seatSizeId: null, quantity: null, unitPrice: null },
      ],
    });
  });
  it('a file is a data URL of JPEG / PNG / PDF only', () => {
    expect(receiptFileSchema.safeParse('data:image/jpeg;base64,/9j/4AAQ').success).toBe(true);
    expect(receiptFileSchema.safeParse('data:application/pdf;base64,JVBERi0=').success).toBe(true);
    expect(receiptFileSchema.safeParse('data:image/gif;base64,R0lGOD').success).toBe(false);
    expect(receiptFileSchema.safeParse('https://example.org/receipt.png').success).toBe(false);
  });
});
