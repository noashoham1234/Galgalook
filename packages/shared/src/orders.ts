import { z } from 'zod';
import { noteField } from './assignments.ts';
import { receiptFileField, type PurchaseDocumentSummary } from './receipt-scan.ts';
import type { ChairRequestStatus } from './chair-requests.ts';
import type { OrderReceiptSummary } from './receipts.ts';

/**
 * Suppliers and orders (Phase 5a, plan approved 2026-12-03). The screen "ספירת מלאי והזמנות"
 * is for the physio manager and management (`orders.manage`); prices are seen only with
 * `orders.prices` (same roles today – the API never returns a price to anyone else).
 * An order's status is derived, never stored: בוטלה when cancelled, otherwise from the
 * received quantities of its lines (receiving is Phase 5b; until then every line has 0).
 */

// ---------- Suppliers ----------

export const SUPPLIER_MESSAGES = {
  notFound: 'הספק לא נמצא.',
  nameTaken: 'כבר יש ספק בשם הזה.',
  inactive: 'הספק מושבת. אפשר להפעיל אותו מחדש בלשונית "ספקים".',
} as const;

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, { error: message })
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

export const SUPPLIER_PHONE_ERROR = 'מספר טלפון לא תקין. אפשר ספרות, רווחים, מקפים, סוגריים ו-+';

export const supplierFormSchema = z.object({
  name: z.string().trim().min(1, { error: 'יש להזין שם ספק' }).max(80, { error: 'שם הספק יכול להכיל עד 80 תווים' }),
  contactName: optionalText(80, 'שם איש הקשר יכול להכיל עד 80 תווים'),
  phone: z
    .string()
    .trim()
    .max(30, { error: SUPPLIER_PHONE_ERROR })
    .refine((v) => v === '' || /^\+?[\d\s()-]{5,}$/.test(v), { error: SUPPLIER_PHONE_ERROR })
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
});
export type SupplierFormInput = z.input<typeof supplierFormSchema>;

/** PATCH /suppliers/:id – any of the fields, or `active` (deactivate / reactivate). */
export const updateSupplierSchema = supplierFormSchema
  .partial()
  .extend({ active: z.boolean().optional() })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { error: 'לא נשלח שינוי' });
export type UpdateSupplierInput = z.input<typeof updateSupplierSchema>;

export interface SupplierView {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  active: boolean;
  /** Orders that are not cancelled and not fully received. */
  openOrders: number;
  totalOrders: number;
}

// ---------- Orders ----------

export const ORDER_STATUSES = ['open', 'partial', 'received', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  open: 'פתוחה',
  partial: 'התקבלה חלקית',
  received: 'התקבלה',
  cancelled: 'בוטלה',
};

/** Orders still waiting for chairs (a request can be linked to them; they can be cancelled). */
export const ACTIVE_ORDER_STATUSES = ['open', 'partial'] as const satisfies readonly OrderStatus[];
export const isActiveOrder = (status: OrderStatus): boolean => (ACTIVE_ORDER_STATUSES as readonly string[]).includes(status);

/**
 * The derived status: cancelled → בוטלה; nothing received → פתוחה; every line received in full
 * (or more) → התקבלה; otherwise התקבלה חלקית.
 */
export function deriveOrderStatus(order: { cancelled: boolean; lines: ReadonlyArray<{ quantity: number; received: number }> }): OrderStatus {
  if (order.cancelled) return 'cancelled';
  const received = order.lines.reduce((sum, l) => sum + l.received, 0);
  if (received === 0) return 'open';
  return order.lines.every((l) => l.received >= l.quantity) ? 'received' : 'partial';
}

/** "הזמנה 12" */
export const orderLabel = (orderNumber: number): string => `הזמנה ${orderNumber}`;

export const ORDER_MESSAGES = {
  notFound: 'ההזמנה לא נמצאה.',
  linesRequired: 'יש להוסיף לפחות דגם אחד',
  tooManyLines: 'אפשר עד 50 דגמים בהזמנה',
  modelMissing: 'יש לבחור דגם מהרשימה',
  sizeMissing: 'יש לבחור מידה מהרשימה',
  quantity: 'כמות בין 1 ל-999',
  price: 'מחיר לא תקין (מספר, עד 2 ספרות אחרי הנקודה)',
  date: 'יש להזין תאריך הזמנה',
  supplierMissing: 'יש לבחור ספק',
  alreadyCancelled: 'ההזמנה כבר בוטלה.',
  notEditable: 'אי אפשר לשנות הזמנה שבוטלה או שהתקבלה במלואה.',
  receivedLine: 'אי אפשר להסיר דגם שכבר התקבלו ממנו כיסאות.',
  belowReceived: 'הכמות לא יכולה להיות קטנה ממה שכבר התקבל.',
  cannotCancel: 'אפשר לבטל רק הזמנה פתוחה או שהתקבלה חלקית.',
  orderNotActive: 'אפשר לשייך בקשה רק להזמנה פתוחה או שהתקבלה חלקית.',
} as const;

/** Up to 2 digits after the point; "" / null → null. Accepts "1,200.50" too. */
export const orderPriceField = z
  .union([z.number(), z.string()])
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (value === null || value === undefined) return null;
    const text = String(value).trim().replace(/[,\s₪]/g, '');
    if (text === '') return null;
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) {
      ctx.addIssue({ code: 'custom', message: ORDER_MESSAGES.price });
      return z.NEVER;
    }
    return Number(text);
  });

export const orderLineSchema = z.object({
  /** An existing line (editing); missing = a new line. */
  id: z.string().optional(),
  modelId: z.string({ error: ORDER_MESSAGES.modelMissing }).min(1, { error: ORDER_MESSAGES.modelMissing }),
  seatSizeId: z.string({ error: ORDER_MESSAGES.sizeMissing }).min(1, { error: ORDER_MESSAGES.sizeMissing }),
  quantity: z.coerce
    .number({ error: ORDER_MESSAGES.quantity })
    .int({ error: ORDER_MESSAGES.quantity })
    .min(1, { error: ORDER_MESSAGES.quantity })
    .max(999, { error: ORDER_MESSAGES.quantity }),
  // No "יצרן" on an order (user decision 2026-12-06): old values stay in the database, unseen.
  unitPrice: orderPriceField,
});
export type OrderLineInput = z.input<typeof orderLineSchema>;

const isRealDate = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
};

/** POST /orders and PUT /orders/:id (the whole order; lines matched by id). */
export const orderFormSchema = z.object({
  supplierId: z.string({ error: ORDER_MESSAGES.supplierMissing }).min(1, { error: ORDER_MESSAGES.supplierMissing }),
  orderedOn: z.string({ error: ORDER_MESSAGES.date }).refine(isRealDate, { error: ORDER_MESSAGES.date }),
  note: noteField,
  lines: z.array(orderLineSchema).min(1, { error: ORDER_MESSAGES.linesRequired }).max(50, { error: ORDER_MESSAGES.tooManyLines }),
  /** "צילום קבלה" (5c): the receipt read for this order, kept with it (added, never replaced). */
  receiptFile: receiptFileField,
});
export type OrderFormInput = z.input<typeof orderFormSchema>;

/** POST /orders/:id/cancel */
export const cancelOrderSchema = z.object({ reason: noteField });

export interface OrderLineView {
  id: string;
  modelId: string;
  modelName: string;
  seatSizeId: string;
  /** "45X40" */
  seatSizeLabel: string;
  quantity: number;
  /** Chairs received from this line (Phase 5b: the sum of its receipt lines). */
  received: number;
  /** Only for users with orders.prices (the key is missing for anyone else). */
  unitPrice?: number | null;
}

/** A request linked to the order ("ממתינות להזמנה"). */
export interface OrderRequestSummary {
  id: string;
  patient: { id: string; displayName: string; departmentName: string };
  modelName: string;
  seatSizeLabel: string;
  urgency: number;
  status: ChairRequestStatus;
}

export interface OrderView {
  id: string;
  orderNumber: number;
  supplier: { id: string; name: string; active: boolean };
  /** "YYYY-MM-DD" */
  orderedOn: string;
  note: string | null;
  status: OrderStatus;
  lines: OrderLineView[];
  totalQuantity: number;
  totalReceived: number;
  /** Sum of quantity × price of the lines that have a price; null when none has one. Only with orders.prices. */
  totalPrice?: number | null;
  createdBy: string;
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
  /** Requests marked "הוזמן" with this order (still waiting first). */
  requests: OrderRequestSummary[];
  /** Receivings from this order (Phase 5b), oldest first. */
  receipts: OrderReceiptSummary[];
  /** Receipt files kept with the order and its receivings (5c), oldest first. */
  documents: PurchaseDocumentSummary[];
}

/**
 * The answer of creating / editing an order (2026-12-06): saving links open requests of the same model
 * + size (up to the quantity, most urgent first, then the oldest) and marks them "הוזמן"; a smaller
 * quantity returns the least urgent extra ones to "פתוחה".
 */
export interface OrderSaveResult extends OrderView {
  /** Requests marked "הוזמן" by this save. */
  requestsLinked: number;
  /** Requests returned to "פתוחה" by this save (a smaller quantity / a model removed). */
  requestsReleased: number;
}

/**
 * The last price of each model + size at a supplier (GET /orders/last-prices?supplierId=…, orders.prices):
 * the newest order of that supplier (not cancelled) that had a price for it. Filled into a new line.
 */
export interface LastPrice {
  modelId: string;
  seatSizeId: string;
  unitPrice: number;
  orderNumber: number;
}

export interface OrderQuery {
  /** Default: every order. 'active' = open + partly received (the "הוזמן" picker). */
  status?: 'all' | 'active';
}

/** "₪1,250.50" / "₪300" */
export function formatPrice(value: number): string {
  return `₪${value.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** Total of the priced lines (quantity × unit price), rounded to agorot; null when no line has a price. */
export function orderTotalPrice(lines: ReadonlyArray<{ quantity: number; unitPrice?: number | null }>): number | null {
  const priced = lines.filter((l) => l.unitPrice !== null && l.unitPrice !== undefined);
  if (priced.length === 0) return null;
  return Math.round(priced.reduce((sum, l) => sum + l.quantity * (l.unitPrice as number) * 100, 0)) / 100;
}

/**
 * Orders for the "הוזמן" picker: active orders, those with a line of exactly the request's
 * model + size first (then the newest).
 */
export function ordersForRequest<
  T extends Pick<OrderView, 'status' | 'orderedOn' | 'orderNumber'> & { lines: ReadonlyArray<{ modelId: string; seatSizeId: string }> },
>(
  orders: T[],
  request: { modelId: string; seatSizeId: string },
): Array<T & { matches: boolean }> {
  return orders
    .filter((o) => isActiveOrder(o.status))
    .map((o) => ({ ...o, matches: o.lines.some((l) => l.modelId === request.modelId && l.seatSizeId === request.seatSizeId) }))
    .sort((a, b) => Number(b.matches) - Number(a.matches) || b.orderedOn.localeCompare(a.orderedOn) || b.orderNumber - a.orderNumber);
}

/** 'סומנה "הוזמן": בקשה אחת' / 'סומנו "הוזמן": 3 בקשות' (after saving an order and on its page). */
export const linkedRequestsText = (n: number): string => (n === 1 ? 'סומנה "הוזמן": בקשה אחת' : `סומנו "הוזמן": ${n} בקשות`);

/** 'חזרה ל"פתוחה": בקשה אחת' / 'חזרו ל"פתוחה": 2 בקשות' (a smaller quantity). */
export const releasedRequestsText = (n: number): string => (n === 1 ? 'חזרה ל"פתוחה": בקשה אחת' : `חזרו ל"פתוחה": ${n} בקשות`);
