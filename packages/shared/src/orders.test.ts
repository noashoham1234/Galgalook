import { describe, expect, it } from 'vitest';
import { deriveOrderStatus, formatPrice, orderFormSchema, ordersForRequest, orderTotalPrice, supplierFormSchema } from './orders.ts';

describe('deriveOrderStatus', () => {
  const lines = (...pairs: Array<[number, number]>) => pairs.map(([quantity, received]) => ({ quantity, received }));
  it('cancelled wins; nothing received = open; all = received; some = partial', () => {
    expect(deriveOrderStatus({ cancelled: true, lines: lines([2, 2]) })).toBe('cancelled');
    expect(deriveOrderStatus({ cancelled: false, lines: lines([2, 0], [1, 0]) })).toBe('open');
    expect(deriveOrderStatus({ cancelled: false, lines: lines([2, 2], [1, 3]) })).toBe('received');
    expect(deriveOrderStatus({ cancelled: false, lines: lines([2, 1], [1, 1]) })).toBe('partial');
    expect(deriveOrderStatus({ cancelled: false, lines: lines([2, 0], [1, 1]) })).toBe('partial');
  });
});

describe('order form', () => {
  const line = { modelId: 'm', seatSizeId: 's', quantity: '2' };
  it('reads prices with commas / ₪, empty → null, refuses 3 decimals', () => {
    const parsed = orderFormSchema.parse({
      supplierId: 'x',
      orderedOn: '2026-12-01',
      note: '  ',
      lines: [{ ...line, unitPrice: '₪1,200.5', manufacturer: ' ' }, { ...line, unitPrice: '' }],
    });
    expect(parsed.note).toBeNull();
    // No "יצרן" on orders (2026-12-06): a sent value is dropped.
    expect(parsed.lines.map((l) => [l.quantity, l.unitPrice, 'manufacturer' in l])).toEqual([[2, 1200.5, false], [2, null, false]]);
    expect(orderFormSchema.safeParse({ supplierId: 'x', orderedOn: '2026-12-01', lines: [{ ...line, unitPrice: '1.234' }] }).success).toBe(false);
  });
  it('needs a real date and at least one line', () => {
    expect(orderFormSchema.safeParse({ supplierId: 'x', orderedOn: '2026-02-29', lines: [line] }).success).toBe(false);
    expect(orderFormSchema.safeParse({ supplierId: 'x', orderedOn: '2028-02-29', lines: [line] }).success).toBe(true);
    expect(orderFormSchema.safeParse({ supplierId: 'x', orderedOn: '2026-12-01', lines: [] }).success).toBe(false);
  });
  it('supplier: name required, phone digits only, empty optional fields → null', () => {
    expect(supplierFormSchema.parse({ name: ' ספק ', contactName: '', phone: '' })).toEqual({ name: 'ספק', contactName: null, phone: null });
    expect(supplierFormSchema.safeParse({ name: '' }).success).toBe(false);
    expect(supplierFormSchema.safeParse({ name: 'ספק', phone: 'טלפון' }).success).toBe(false);
    expect(supplierFormSchema.parse({ name: 'ספק', phone: '(03) 123-4567' }).phone).toBe('(03) 123-4567');
  });
});

describe('prices', () => {
  it('total of priced lines only, null when none; formatted with ₪', () => {
    expect(orderTotalPrice([{ quantity: 3, unitPrice: 1250.5 }, { quantity: 2, unitPrice: null }, { quantity: 1, unitPrice: 0.1 }])).toBe(3751.6);
    expect(orderTotalPrice([{ quantity: 3, unitPrice: null }, { quantity: 1 }])).toBeNull();
    expect(formatPrice(1250.5)).toBe('₪1,250.50');
    expect(formatPrice(300)).toBe('₪300');
  });
});

describe('ordersForRequest', () => {
  it('active orders only, those with the same model + size first, then the newest', () => {
    const order = (orderNumber: number, orderedOn: string, status: 'open' | 'partial' | 'received' | 'cancelled', modelId: string) => ({
      orderNumber,
      orderedOn,
      status,
      lines: [{ modelId, seatSizeId: 's' }],
    });
    const picked = ordersForRequest(
      [order(1, '2026-11-01', 'open', 'm'), order(2, '2026-11-20', 'open', 'x'), order(3, '2026-11-25', 'cancelled', 'm'), order(4, '2026-11-10', 'partial', 'm')],
      { modelId: 'm', seatSizeId: 's' },
    );
    expect(picked.map((o) => [o.orderNumber, o.matches])).toEqual([[4, true], [1, true], [2, false]]);
  });
});

describe('request counts in words', () => {
  it('one / many', async () => {
    const { linkedRequestsText, releasedRequestsText } = await import('./orders.ts');
    expect(linkedRequestsText(1)).toBe('סומנה "הוזמן": בקשה אחת');
    expect(linkedRequestsText(3)).toBe('סומנו "הוזמן": 3 בקשות');
    expect(releasedRequestsText(2)).toBe('חזרו ל"פתוחה": 2 בקשות');
  });
});
