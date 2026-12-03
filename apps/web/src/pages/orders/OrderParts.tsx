import {
  cancelOrderSchema,
  formatSeatSize,
  ORDER_STATUS_LABELS,
  orderFormSchema,
  supplierFormSchema,
  type OrderStatus,
  type OrderView,
  type SupplierView,
} from '@galgalook/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { useAddSupplier, useCancelOrder, useSaveOrder, useSuppliers, useUpdateSupplier } from '../../api/orders.ts';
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
  manufacturer: string;
  unitPrice: string;
  /** Names of an existing line's model / size, in case they are no longer in the catalog. */
  modelName?: string;
  seatSizeLabel?: string;
}

/**
 * "הזמנה חדשה" / "עריכת הזמנה": supplier, date, lines (model, size, quantity, optional
 * manufacturer and – for orders.prices – price per chair), note. Nothing is saved before "שמירה".
 */
export function OrderDialog({ order, onClose, onSaved }: { order: OrderView | null; onClose: () => void; onSaved?: (order: OrderView) => void }) {
  const catalogs = useCatalogs();
  const suppliers = useSuppliers();
  const save = useSaveOrder();
  const toast = useToast();
  const showPrices = useCan('orders.prices');
  const nextKey = useRef(1);
  const newLine = (): LineState => ({ key: nextKey.current++, modelId: '', seatSizeId: '', quantity: '1', manufacturer: '', unitPrice: '' });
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
          manufacturer: l.manufacturer ?? '',
          unitPrice: l.unitPrice === null || l.unitPrice === undefined ? '' : String(l.unitPrice),
          modelName: l.modelName,
          seatSizeLabel: l.seatSizeLabel,
        }))
      : [newLine()],
  );
  const [errors, setErrors] = useState<Errors>({});

  const clearError = (key: string) => setErrors((e) => (e[key] ? { ...e, [key]: '' } : e));
  const setLine = (index: number, key: keyof LineState, value: string) => {
    setLines((ls) => ls.map((l, i) => (i === index ? { ...l, [key]: value } : l)));
    clearError(`lines.${index}.${key}`);
  };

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
        manufacturer: l.manufacturer,
        // Without the price permission the field is not shown; an existing price is kept as it was.
        unitPrice: showPrices ? l.unitPrice : (order?.lines.find((o) => o.id === l.id)?.unitPrice ?? null),
      })),
    };
    const parsed = orderFormSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(toErrors(parsed.error.issues));
      return focusFirstError();
    }
    try {
      const saved = await save.mutateAsync({ id: order?.id, input: parsed.data });
      toast.show(order ? `הזמנה ${saved.orderNumber} נשמרה` : `הזמנה ${saved.orderNumber} נוצרה`, 'success');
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
                    <h3 className="font-semibold text-navy-900">שורה {i + 1}</h3>
                    {lines.length > 1 ? (
                      <button
                        type="button"
                        className={buttonClass('ghost', 'min-h-10 px-2 text-red-700')}
                        aria-label={`הסרת שורה ${i + 1}`}
                        onClick={() => {
                          setLines((ls) => ls.filter((_, j) => j !== i));
                          setErrors({});
                        }}
                      >
                        <Trash2 aria-hidden="true" className="size-5" />
                      </button>
                    ) : null}
                  </div>
                  <div className={`grid gap-3 sm:grid-cols-2 ${showPrices ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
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
                    <Field label="יצרן" error={err('manufacturer')}>
                      {(p) => (
                        <input {...p} value={line.manufacturer} onChange={(e) => setLine(i, 'manufacturer', e.target.value)} className={inputClass} autoComplete="off" />
                      )}
                    </Field>
                    {showPrices ? (
                      <Field label="מחיר לכיסא (₪)" error={err('unitPrice')}>
                        {(p) => (
                          <input
                            {...p}
                            inputMode="decimal"
                            value={line.unitPrice}
                            onChange={(e) => setLine(i, 'unitPrice', e.target.value)}
                            className={`${inputClass} ltr-nums`}
                            autoComplete="off"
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
              הוספת שורה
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

/** "ביטול הזמנה" with an optional reason. Requests linked to it stay "הוזמן". */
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
              {waiting === 1 ? 'בקשה אחת מחכה להזמנה הזו' : `${waiting} בקשות מחכות להזמנה הזו`} – הן יישארו "הוזמן". אפשר לבטל או לעדכן אותן במסך "בקשות לכיסאות".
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
