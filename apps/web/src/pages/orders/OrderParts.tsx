import {
  cancelOrderSchema,
  CSV_SAMPLES,
  formatSeatSize,
  linkedRequestsText,
  readOrderLinesCsv,
  type CsvProblem,
  ORDER_STATUS_LABELS,
  orderFormSchema,
  releasedRequestsText,
  supplierFormSchema,
  type OrderStatus,
  type OrderView,
  type ReceiptSuggestion,
  type SupplierView,
} from '@galgalook/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ReceiptFilledBanner, ReceiptKeptNote, ReceiptScanButton } from './ReceiptParts.tsx';
import { CsvFileButton, CsvProblems } from './CsvParts.tsx';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { useAddSupplier, useCancelOrder, useLastPrices, useSaveOrder, useSuppliers, useUpdateSupplier } from '../../api/orders.ts';
import { useCan } from '../../auth/useCan.ts';
import { Field } from '../../components/Field.tsx';
import { Modal, ModalBody, ModalFooter, modalFormClass } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, inputClass } from '../../components/ui.ts';
import { focusFirstError } from '../../lib/focusError.ts';
import { todayIsoDate } from '../../lib/format.ts';

type Errors = Record<string, string>;

/** zod issues / server field errors → { "lines.0.quantity": "…" } (the first message per field). */
function toErrors(issues: ReadonlyArray<{ path: string | ReadonlyArray<PropertyKey>; message: string }>): Errors {
  const errors: Errors = {};
  for (const issue of issues) {
    const key = typeof issue.path === 'string' ? issue.path : issue.path.map(String).join('.');
    errors[key] ??= issue.message;
  }
  return errors;
}

const STATUS_STYLES: Record<OrderStatus, string> = {
  open: 'bg-sky-50 text-sky-900 ring-sky-200',
  partial: 'bg-amber-50 text-amber-900 ring-amber-300',
  received: 'bg-teal-50 text-teal-900 ring-teal-200',
  cancelled: 'bg-slate-100 text-slate-700 ring-slate-300',
};

export function OrderStatusTag({ status }: { status: OrderStatus }) {
  return (
    <span data-order-status={status} className={`inline-flex rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ring-1 ring-inset ${STATUS_STYLES[status]}`}>
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}

/** "TIS · 45X45 × 3" */
export function LineText({ line }: { line: { modelName: string; seatSizeLabel: string; quantity: number } }) {
  return (
    <span className="whitespace-nowrap">
      {line.modelName} · <span className="ltr-nums">{line.seatSizeLabel}</span> × <span className="ltr-nums">{line.quantity}</span>
    </span>
  );
}

// ---------- Suppliers ----------

/** Add (no supplier) or edit a supplier: name, contact person, phone. */
export function SupplierDialog({ supplier, onClose }: { supplier: SupplierView | null; onClose: () => void }) {
  const add = useAddSupplier();
  const update = useUpdateSupplier();
  const toast = useToast();
  const [values, setValues] = useState({ name: supplier?.name ?? '', contactName: supplier?.contactName ?? '', phone: supplier?.phone ?? '' });
  const [errors, setErrors] = useState<Errors>({});
  const pending = add.isPending || update.isPending;

  const set = (key: keyof typeof values) => (value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = supplierFormSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(toErrors(parsed.error.issues));
      return focusFirstError();
    }
    try {
      if (supplier) await update.mutateAsync({ id: supplier.id, input: parsed.data });
      else await add.mutateAsync(parsed.data);
      toast.show(supplier ? 'פרטי הספק נשמרו' : `הספק "${parsed.data.name}" נוסף`, 'success');
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors.length) setErrors(toErrors(e.fieldErrors));
      else setErrors({ form: e instanceof ApiError ? e.message : 'השמירה נכשלה. נסו שוב.' });
      focusFirstError();
    }
  };

  const text = (key: keyof typeof values, label: string, extra: { required?: boolean; type?: string; autoFocus?: boolean } = {}) => (
    <Field label={label} required={extra.required} error={errors[key] || undefined}>
      {(p) => (
        <input
          {...p}
          type={extra.type ?? 'text'}
          value={values[key]}
          onChange={(e) => set(key)(e.target.value)}
          className={`${inputClass} ${extra.type === 'tel' ? 'text-start' : ''}`}
          autoComplete="off"
          dir={extra.type === 'tel' ? 'ltr' : undefined}
          data-autofocus={extra.autoFocus || undefined}
        />
      )}
    </Field>
  );

  return (
    <Modal open onClose={onClose} title={supplier ? `עריכת ספק: ${supplier.name}` : 'הוספת ספק'}>
      <form onSubmit={(e) => void submit(e)} noValidate className={modalFormClass}>
        <ModalBody className="space-y-4 pt-2">
          {text('name', 'שם הספק', { required: true, autoFocus: true })}
          {text('contactName', 'איש קשר')}
          {text('phone', 'טלפון', { type: 'tel' })}
          {errors.form ? (
            <p role="alert" data-invalid="true" className="font-medium text-red-700">
              {errors.form}
            </p>
          ) : null}
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary')} disabled={pending}>
            {pending ? 'שומרים…' : 'שמירה'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// ---------- Orders ----------

interface LineState {
  key: number;
  id?: string;
  modelId: string;
  seatSizeId: string;
  quantity: string;
  unitPrice: string;
  /**
   * The price may still be filled from the supplier's last order (2026-12-06): a new line, or an
   * existing one whose model / size was changed – until the price is typed by hand.
   */
  priceAuto: boolean;
  /** The order the filled price came from ("לפי הזמנה 12"). */
  priceFrom: number | null;
  /** The price came from the receipt (5c). */
  priceFromReceipt?: boolean;
  /** The price came from an imported CSV file (5e). */
  priceFromFile?: boolean;
  /** The text of the receipt line this model was filled from (5c). */
  receiptText?: string;
  /** Names of an existing line's model / size, in case they are no longer in the catalog. */
  modelName?: string;
  seatSizeLabel?: string;
}

/**
 * "הזמנה חדשה" / "עריכת הזמנה": supplier, date, models ("דגם 1", "דגם 2"…: model, size, quantity and –
 * for orders.prices – price per chair, filled from the supplier's last order of that model + size and
 * changeable), note. No "יצרן" (2026-12-06). Nothing is saved before "שמירה"; the message after saving
 * says how many requests were marked "הוזמן" / returned to "פתוחה".
 */
export function OrderDialog({ order, onClose, onSaved }: { order: OrderView | null; onClose: () => void; onSaved?: (order: OrderView) => void }) {
  const catalogs = useCatalogs();
  const suppliers = useSuppliers();
  const save = useSaveOrder();
  const toast = useToast();
  const showPrices = useCan('orders.prices');
  const nextKey = useRef(1);
  const newLine = (): LineState => ({ key: nextKey.current++, modelId: '', seatSizeId: '', quantity: '1', unitPrice: '', priceAuto: true, priceFrom: null });
  const [supplierId, setSupplierId] = useState(order?.supplier.id ?? '');
  const [orderedOn, setOrderedOn] = useState(order?.orderedOn ?? todayIsoDate());
  const [note, setNote] = useState(order?.note ?? '');
  const [lines, setLines] = useState<LineState[]>(() =>
    order
      ? order.lines.map((l) => ({
          key: nextKey.current++,
          id: l.id,
          modelId: l.modelId,
          seatSizeId: l.seatSizeId,
          quantity: String(l.quantity),
          unitPrice: l.unitPrice === null || l.unitPrice === undefined ? '' : String(l.unitPrice),
          priceAuto: false,
          priceFrom: null,
          modelName: l.modelName,
          seatSizeLabel: l.seatSizeLabel,
        }))
      : [newLine()],
  );
  const [errors, setErrors] = useState<Errors>({});
  // "צילום קבלה" (5c): the suggestion that filled the form and the file kept with the order on save.
  const [receipt, setReceipt] = useState<{ suggestion: ReceiptSuggestion; file: string | null } | null>(null);

  /**
   * Fills the form from the receipt: the supplier (when it is in the list), the date, and one model
   * line per receipt line (empty lines are replaced, filled ones kept). Nothing is saved.
   */
  // "ייבוא מקובץ" (5e): what the file filled and what it could not use.
  const [csv, setCsv] = useState<{ fileName: string; count: number; merged: number; problems: CsvProblem[]; error: string | null } | null>(null);

  /** Lines from a CSV file (דגם, מידה, כמות, מחיר): empty lines replaced, filled ones kept; nothing saved. */
  const [pendingCsv, setPendingCsv] = useState<{ rows: string[][]; fileName: string } | null>(null);
  const applyCsv = (rows: string[][], fileName: string) => {
    // Matched only against a loaded catalog: a file chosen at once waits for it (see the effect below).
    if (!catalogs.data) return setPendingCsv({ rows, fileName });
    const read = readOrderLinesCsv(rows, { models: catalogs.data.models, seatSizes: catalogs.data.seatSizes });
    setCsv({ fileName, count: read.lines.length, merged: read.merged, problems: read.problems, error: read.error });
    if (read.error || read.lines.length === 0) return;
    const fromFile = read.lines.map(
      (l): LineState => ({
        key: nextKey.current++,
        modelId: l.modelId,
        seatSizeId: l.seatSizeId,
        quantity: String(l.quantity),
        unitPrice: l.unitPrice !== null ? String(l.unitPrice) : '',
        priceAuto: l.unitPrice === null,
        priceFrom: null,
        priceFromFile: l.unitPrice !== null,
      }),
    );
    setLines((ls) => [...ls.filter((l) => l.modelId || l.seatSizeId), ...fromFile].slice(0, 50));
    setErrors({});
  };

  useEffect(() => {
    if (pendingCsv && catalogs.data) {
      setPendingCsv(null);
      applyCsv(pendingCsv.rows, pendingCsv.fileName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the catalog arrives
  }, [pendingCsv, catalogs.data]);

  const applyReceipt = (suggestion: ReceiptSuggestion, file: string) => {
    setReceipt({ suggestion, file });
    if (suggestion.supplierId && supplierOptions.some((s) => s.id === suggestion.supplierId)) setSupplierId(suggestion.supplierId);
    if (suggestion.documentDate) setOrderedOn(suggestion.documentDate);
    const fromReceipt = suggestion.lines.map(
      (l): LineState => ({
        key: nextKey.current++,
        modelId: l.modelId ?? '',
        seatSizeId: l.seatSizeId ?? '',
        quantity: String(l.quantity ?? 1),
        unitPrice: l.unitPrice !== null ? String(l.unitPrice) : '',
        priceAuto: l.unitPrice === null,
        priceFrom: null,
        priceFromReceipt: l.unitPrice !== null,
        receiptText: l.description,
      }),
    );
    setLines((ls) => [...ls.filter((l) => l.modelId || l.seatSizeId), ...fromReceipt].slice(0, 50));
    setErrors({});
  };

  const clearError = (key: string) => setErrors((e) => (e[key] ? { ...e, [key]: '' } : e));
  const setLine = (index: number, key: 'modelId' | 'seatSizeId' | 'quantity' | 'unitPrice', value: string) => {
    setLines((ls) =>
      ls.map((l, i) => {
        if (i !== index) return l;
        // A price typed by hand is never replaced; a new model / size may be priced again.
        if (key === 'unitPrice') return { ...l, unitPrice: value, priceAuto: false, priceFrom: null, priceFromReceipt: false, priceFromFile: false };
        if (key === 'modelId' || key === 'seatSizeId') return { ...l, [key]: value, priceAuto: l.priceAuto || l.unitPrice === '' || Boolean(l.id) };
        return { ...l, [key]: value };
      }),
    );
    clearError(`lines.${index}.${key}`);
  };

  // The supplier's last prices fill the lines that may still be priced automatically.
  const lastPrices = useLastPrices(showPrices ? supplierId : '');
  useEffect(() => {
    const prices = lastPrices.data;
    if (!prices) return;
    setLines((ls) => {
      let changed = false;
      const next = ls.map((l) => {
        if (!l.priceAuto || !l.modelId || !l.seatSizeId) return l;
        const found = prices.find((p) => p.modelId === l.modelId && p.seatSizeId === l.seatSizeId);
        const unitPrice = found ? String(found.unitPrice) : l.priceFrom !== null ? '' : l.unitPrice;
        const priceFrom = found ? found.orderNumber : null;
        if (unitPrice === l.unitPrice && priceFrom === l.priceFrom) return l;
        changed = true;
        return { ...l, unitPrice, priceFrom };
      });
      return changed ? next : ls;
    });
  }, [lastPrices.data, lines]);

  // A deactivated supplier stays selectable only on the order that already has it.
  const supplierOptions = (suppliers.data ?? []).filter((s) => s.active || s.id === order?.supplier.id);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const input = {
      supplierId,
      orderedOn,
      note,
      lines: lines.map((l) => ({
        id: l.id,
        modelId: l.modelId,
        seatSizeId: l.seatSizeId,
        quantity: l.quantity,
        // Without the price permission the field is not shown; an existing price is kept as it was.
        unitPrice: showPrices ? l.unitPrice : (order?.lines.find((o) => o.id === l.id)?.unitPrice ?? null),
      })),
      receiptFile: receipt?.file ?? null,
    };
    const parsed = orderFormSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(toErrors(parsed.error.issues));
      return focusFirstError();
    }
    try {
      const saved = await save.mutateAsync({ id: order?.id, input: parsed.data });
      const counts = [
        saved.requestsLinked ? linkedRequestsText(saved.requestsLinked) : null,
        saved.requestsReleased ? releasedRequestsText(saved.requestsReleased) : null,
      ].filter(Boolean);
      toast.show(order ? `הזמנה ${saved.orderNumber} נשמרה` : `הזמנה ${saved.orderNumber} נוצרה`, 'success', counts.length ? { details: counts.join('\n') } : undefined);
      onSaved?.(saved);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors.length) setErrors(toErrors(e.fieldErrors));
      else setErrors({ form: e instanceof ApiError ? e.message : 'השמירה נכשלה. נסו שוב.' });
      focusFirstError();
    }
  };

  const models = catalogs.data?.models ?? [];
  const sizes = catalogs.data?.seatSizes ?? [];
  const lineError = errors.lines;

  return (
    <Modal open onClose={onClose} title={order ? `עריכת הזמנה ${order.orderNumber}` : 'הזמנה חדשה'} size="lg">
      <form onSubmit={(e) => void submit(e)} noValidate className={modalFormClass}>
        <ModalBody className="space-y-5 pt-2">
          <ReceiptScanButton onRead={applyReceipt} />
          <CsvFileButton
            label="ייבוא דגמים מקובץ"
            sampleHref={CSV_SAMPLES.orderLines}
            hint="קובץ CSV (אפשר לשמור מאקסל) עם העמודות: דגם, מידה, כמות, מחיר (רשות)."
            onRows={applyCsv}
            disabled={!catalogs.data}
          />
          {csv ? (
            <div role="status" className="space-y-1 rounded-lg bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-300 ring-inset" data-csv-filled>
              {csv.error ? (
                <p className="font-semibold">{csv.error}</p>
              ) : (
                <p className="font-semibold">
                  {csv.count === 1 ? 'דגם אחד' : `${csv.count} דגמים`} מולאו מהקובץ {csv.fileName} – יש לבדוק לפני השמירה.
                </p>
              )}
              {csv.merged ? <p>{csv.merged === 1 ? 'שורה אחת חזרה על דגם ומידה ואוחדה' : `${csv.merged} שורות חזרו על דגם ומידה ואוחדו`} (הכמויות חוברו).</p> : null}
              <CsvProblems problems={csv.problems} />
            </div>
          ) : null}
          {receipt ? (
            <ReceiptFilledBanner suggestion={receipt.suggestion}>
              {receipt.file ? <ReceiptKeptNote what="ההזמנה" onRemove={() => setReceipt({ ...receipt, file: null })} /> : null}
            </ReceiptFilledBanner>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="ספק"
              required
              error={errors.supplierId || undefined}
              hint={suppliers.isSuccess && supplierOptions.length === 0 ? 'אין ספקים פעילים. יש להוסיף ספק בלשונית "ספקים".' : undefined}
            >
              {(p) => (
                <select
                  {...p}
                  value={supplierId}
                  onChange={(e) => {
                    setSupplierId(e.target.value);
                    clearError('supplierId');
                  }}
                  className={inputClass}
                  data-autofocus
                >
                  <option value="">בחירת ספק</option>
                  {supplierOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.active ? '' : ' (מושבת)'}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="תאריך ההזמנה" required error={errors.orderedOn || undefined}>
              {(p) => (
                <input
                  {...p}
                  type="date"
                  value={orderedOn}
                  onChange={(e) => {
                    setOrderedOn(e.target.value);
                    clearError('orderedOn');
                  }}
                  className={inputClass}
                />
              )}
            </Field>
          </div>

          <fieldset className="space-y-3" data-invalid={lineError ? 'true' : undefined}>
            <legend className="mb-1 text-lg font-bold text-navy-950">מה הוזמן</legend>
            {lines.map((line, i) => {
              const err = (key: string) => errors[`lines.${i}.${key}`] || undefined;
              const modelMissing = line.modelId && !models.some((m) => m.id === line.modelId);
              const sizeMissing = line.seatSizeId && !sizes.some((s) => s.id === line.seatSizeId);
              return (
                <div key={line.key} data-order-line={i} className="rounded-lg border border-navy-200 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-navy-900">דגם {i + 1}</h3>
                    {lines.length > 1 ? (
                      <button
                        type="button"
                        className={buttonClass('ghost', 'min-h-10 px-2 text-red-700')}
                        aria-label={`הסרת דגם ${i + 1}`}
                        onClick={() => {
                          setLines((ls) => ls.filter((_, j) => j !== i));
                          setErrors({});
                        }}
                      >
                        <Trash2 aria-hidden="true" className="size-5" />
                      </button>
                    ) : null}
                  </div>
                  {line.receiptText ? (
                    <p className={`mb-2 text-sm ${line.modelId && line.seatSizeId ? 'text-navy-600' : 'font-medium text-amber-900'}`} data-receipt-line={line.modelId && line.seatSizeId ? 'matched' : 'choose'}>
                      בקבלה: {line.receiptText}
                      {line.modelId && line.seatSizeId ? '' : ' – יש לבחור דגם ומידה'}
                    </p>
                  ) : null}
                  <div className={`grid gap-3 sm:grid-cols-2 ${showPrices ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
                    <Field label="דגם" required error={err('modelId')}>
                      {(p) => (
                        <select {...p} value={line.modelId} onChange={(e) => setLine(i, 'modelId', e.target.value)} className={inputClass}>
                          <option value="">בחירה</option>
                          {modelMissing ? <option value={line.modelId}>{line.modelName}</option> : null}
                          {models.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                    <Field label="מידה" required error={err('seatSizeId')}>
                      {(p) => (
                        <select {...p} value={line.seatSizeId} onChange={(e) => setLine(i, 'seatSizeId', e.target.value)} className={inputClass}>
                          <option value="">בחירה</option>
                          {sizeMissing ? <option value={line.seatSizeId}>{line.seatSizeLabel}</option> : null}
                          {sizes.map((s) => (
                            <option key={s.id} value={s.id}>
                              {formatSeatSize(s)}
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                    <Field label="כמות" required error={err('quantity')}>
                      {(p) => (
                        <input
                          {...p}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={999}
                          value={line.quantity}
                          onChange={(e) => setLine(i, 'quantity', e.target.value)}
                          className={`${inputClass} ltr-nums`}
                        />
                      )}
                    </Field>
                    {showPrices ? (
                      <Field
                        label="מחיר לכיסא (₪)"
                        error={err('unitPrice')}
                        hint={
                          line.priceFromReceipt
                            ? 'לפי הקבלה – אפשר לשנות'
                            : line.priceFromFile
                              ? 'מהקובץ – אפשר לשנות'
                              : line.priceFrom !== null ? `לפי הזמנה ${line.priceFrom} – אפשר לשנות` : undefined
                        }
                      >
                        {(p) => (
                          <input
                            {...p}
                            inputMode="decimal"
                            value={line.unitPrice}
                            onChange={(e) => setLine(i, 'unitPrice', e.target.value)}
                            className={`${inputClass} ltr-nums`}
                            autoComplete="off"
                            data-price-auto={line.priceFrom !== null || undefined}
                          />
                        )}
                      </Field>
                    ) : null}
                  </div>
                </div>
              );
            })}
            {lineError ? <p className="text-sm font-medium text-red-700">{lineError}</p> : null}
            <button type="button" className={buttonClass('secondary')} onClick={() => setLines((ls) => [...ls, newLine()])} disabled={lines.length >= 50}>
              <Plus aria-hidden="true" className="size-5" />
              הוספת דגם
            </button>
          </fieldset>

          <Field label="הערה" error={errors.note || undefined}>
            {(p) => <textarea {...p} value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`${inputClass} py-2`} />}
          </Field>
          {errors.form ? (
            <p role="alert" data-invalid="true" className="font-medium text-red-700">
              {errors.form}
            </p>
          ) : null}
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary')} disabled={save.isPending}>
            {save.isPending ? 'שומרים…' : 'שמירה'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

/** "ביטול הזמנה" with an optional reason. Its "הוזמן" requests go back to "פתוחה" (2026-12-06). */
export function CancelOrderDialog({ order, onClose }: { order: OrderView; onClose: () => void }) {
  const cancel = useCancelOrder();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = cancelOrderSchema.safeParse({ reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]!.message);
      return focusFirstError();
    }
    try {
      await cancel.mutateAsync({ id: order.id, reason });
      toast.show(`הזמנה ${order.orderNumber} בוטלה`, 'success');
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'הביטול נכשל. נסו שוב.');
      focusFirstError();
    }
  };

  const waiting = order.requests.filter((r) => r.status === 'ordered').length;
  return (
    <Modal open onClose={onClose} title={`ביטול הזמנה ${order.orderNumber}`} role="alertdialog">
      <form onSubmit={(e) => void submit(e)} noValidate className={modalFormClass}>
        <ModalBody className="space-y-4 pt-2">
          <p className="text-navy-800">ההזמנה תסומן "בוטלה" ותישאר ברשימה.</p>
          {waiting ? (
            <p className="rounded-lg bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-300 ring-inset">
              {waiting === 1 ? 'בקשה אחת תחזור ל"פתוחה"' : `${waiting} בקשות יחזרו ל"פתוחה"`}, ומי שביקש/ה יקבל/תקבל הודעה בפעמון.
            </p>
          ) : null}
          <Field label="סיבה (רשות)" error={error ?? undefined}>
            {(p) => (
              <input
                {...p}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError(null);
                }}
                className={inputClass}
                autoComplete="off"
              />
            )}
          </Field>
        </ModalBody>
        <ModalFooter>
          <button type="button" data-autofocus className={buttonClass('secondary')} onClick={onClose}>
            חזרה
          </button>
          <button type="submit" className={buttonClass('danger')} disabled={cancel.isPending}>
            ביטול ההזמנה
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
