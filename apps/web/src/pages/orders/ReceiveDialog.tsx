import {
  assetCodeRanges,
  DUPLICATE_SERIAL_CODE,
  formatSeatSize,
  MAX_CHAIRS_PER_RECEIPT,
  OVER_RECEIVE_CODE,
  overReceivedLines,
  receiveFromOrderSchema,
  receiveWithoutOrderSchema,
  remainingOnLine,
  type OrderView,
  type ReceiptView,
  type ReceiptSuggestion,
  type ReceiveInput,
} from '@galgalook/shared';
import { Printer } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { newIdempotencyKey, useReceive } from '../../api/orders.ts';
import { Field } from '../../components/Field.tsx';
import { Modal, ModalBody, ModalFooter, modalFormClass } from '../../components/Modal.tsx';
import { buttonClass, inputClass } from '../../components/ui.ts';
import { focusFirstError } from '../../lib/focusError.ts';
import { todayIsoDate } from '../../lib/format.ts';
import { StorageChoice } from '../assignments/AssignmentFields.tsx';
import { ReceiptFilledBanner, ReceiptKeptNote, ReceiptScanButton } from './ReceiptParts.tsx';

type Errors = Record<string, string>;
const toErrors = (
  issues: ReadonlyArray<{
    path: string | ReadonlyArray<PropertyKey>;
    message: string;
  }>,
): Errors => {
  const errors: Errors = {};
  for (const i of issues) errors[typeof i.path === 'string' ? i.path : i.path.map(String).join('.')] ??= i.message;
  return errors;
};

/** A confirmation the server (or the screen) asks for before saving. */
interface Confirm {
  kind: 'over' | 'serial';
  message: string;
}

const countInput = (value: string) => Math.min(MAX_CHAIRS_PER_RECEIPT, Math.max(0, Math.trunc(Number(value) || 0)));

/**
 * "קליטת כיסאות" (Phase 5b): from an order (how many of each line arrived) or without an order
 * ("תרומה" / "אחר": model, size, quantity; no manufacturer – added in the chair's edit form, 2026-12-06). One storage room and date for all; optional
 * serial numbers. More than ordered or an existing serial number → a confirmation first. At the end:
 * the codes received and "הדפסת ברקודים". One idempotency key per dialog: a double click or a resend
 * never creates chairs twice.
 */
export function ReceiveDialog({ order, onClose }: { order: OrderView | null; onClose: () => void }) {
  const catalogs = useCatalogs();
  const receive = useReceive();
  const navigate = useNavigate();
  const [key] = useState(newIdempotencyKey);
  const [quantities, setQuantities] = useState<string[]>(() => (order ? order.lines.map((l) => String(remainingOnLine(l))) : ['1']));
  const [serials, setSerials] = useState<string[][]>(() => (order ? order.lines.map(() => []) : [[]]));
  const [source, setSource] = useState<'donation' | 'other'>('donation');
  const [modelId, setModelId] = useState('');
  const [seatSizeId, setSeatSizeId] = useState('');
  const [storageLocationId, setStorage] = useState<string | null>(null);
  const [receivedOn, setReceivedOn] = useState(todayIsoDate());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [allowed, setAllowed] = useState({ over: false, serial: false });
  const [done, setDone] = useState<ReceiptView | null>(null);
  // "צילום קבלה" (5c): what the receipt filled, notes about lines that did not fit, and the file kept on receiving.
  const [receipt, setReceipt] = useState<{ suggestion: ReceiptSuggestion; file: string | null; notes: string[] } | null>(null);

  /**
   * Fills the quantities from the receipt: from an order, each order line gets the chairs of the same
   * model + size on the receipt (others 0); without an order, the first recognized line. Lines that
   * do not fit are listed. Nothing is saved before "קליטה".
   */
  const applyReceipt = (suggestion: ReceiptSuggestion, file: string) => {
    const notes: string[] = [];
    if (order) {
      const used = new Set<number>();
      setQuantities(
        order.lines.map((l) => {
          let sum = 0;
          suggestion.lines.forEach((s, i) => {
            if (s.modelId === l.modelId && s.seatSizeId === l.seatSizeId) {
              sum += s.quantity ?? 1;
              used.add(i);
            }
          });
          return String(sum);
        }),
      );
      suggestion.lines.forEach((s, i) => {
        if (!used.has(i)) notes.push(`בקבלה יש גם: ${s.description || 'שורה לא מזוהה'} – לא נמצא בהזמנה הזו.`);
      });
    } else {
      const first = suggestion.lines.find((s) => s.modelId || s.seatSizeId) ?? suggestion.lines[0]!;
      setModelId(first.modelId ?? '');
      setSeatSizeId(first.seatSizeId ?? '');
      setQuantities([String(first.quantity ?? 1)]);
      if (!first.modelId || !first.seatSizeId) notes.push(`בקבלה: ${first.description} – יש לבחור דגם ומידה.`);
      const others = suggestion.lines.length - 1;
      if (others > 0) notes.push(others === 1 ? 'בקבלה יש עוד דגם אחד – יש לקלוט אותו בנפרד.' : `בקבלה יש עוד ${others} דגמים – יש לקלוט כל דגם בנפרד.`);
    }
    if (suggestion.documentDate) setReceivedOn(suggestion.documentDate);
    setReceipt({ suggestion, file, notes });
    setErrors({});
  };

  const clear = (k: string) => setErrors((e) => (e[k] ? { ...e, [k]: '' } : e));

  const build = (allow: { over: boolean; serial: boolean }): ReceiveInput =>
    order
      ? {
          source: 'order',
          idempotencyKey: key,
          orderId: order.id,
          storageLocationId: storageLocationId ?? '',
          receivedOn,
          note,
          lines: order.lines.map((l, i) => ({
            orderLineId: l.id,
            quantity: quantities[i] ?? '0',
            serialNumbers: serials[i]?.slice(0, countInput(quantities[i] ?? '0')),
          })),
          allowOverReceive: allow.over,
          allowDuplicateSerials: allow.serial,
          receiptFile: receipt?.file ?? null,
        }
      : ({
          source,
          idempotencyKey: key,
          modelId,
          seatSizeId,
          quantity: quantities[0] ?? '',
          storageLocationId: storageLocationId ?? '',
          receivedOn,
          note,
          serialNumbers: serials[0]?.slice(0, countInput(quantities[0] ?? '0')),
          allowDuplicateSerials: allow.serial,
          receiptFile: receipt?.file ?? null,
        } as ReceiveInput);

  const submit = async (allow = allowed) => {
    const input = build(allow);
    const parsed = order ? receiveFromOrderSchema.safeParse(input) : receiveWithoutOrderSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(toErrors(parsed.error.issues));
      setConfirm(null);
      return focusFirstError();
    }
    // The screen already knows when more than ordered arrives – ask before sending.
    if (order && !allow.over && parsed.data.source === 'order') {
      const over = overReceivedLines(parsed.data.lines, order.lines);
      if (over.length) {
        const text = over.map((o) => {
          const line = order.lines.find((l) => l.id === o.orderLineId)!;
          return `${line.modelName} · ${line.seatSizeLabel}: הוזמנו ${line.quantity}, כבר התקבלו ${line.received}, עכשיו ${o.quantity}`;
        });
        setConfirm({
          kind: 'over',
          message: `מתקבלים יותר כיסאות ממה שהוזמן – ${text.join('; ')}.`,
        });
        return;
      }
    }
    try {
      setDone(await receive.mutateAsync(input));
      setConfirm(null);
    } catch (e) {
      if (e instanceof ApiError && (e.code === OVER_RECEIVE_CODE || e.code === DUPLICATE_SERIAL_CODE)) {
        setConfirm({
          kind: e.code === OVER_RECEIVE_CODE ? 'over' : 'serial',
          message: e.message,
        });
        return;
      }
      setConfirm(null);
      if (e instanceof ApiError && e.fieldErrors.length) setErrors(toErrors(e.fieldErrors));
      else
        setErrors({
          form: e instanceof ApiError ? e.message : 'הקליטה נכשלה. נסו שוב.',
        });
      focusFirstError();
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };

  const title = done
    ? `נקלטו ${done.totalChairs === 1 ? 'כיסא אחד' : `${done.totalChairs} כיסאות`}`
    : order
      ? `קליטת כיסאות – הזמנה ${order.orderNumber}`
      : 'קליטה בלי הזמנה';

  if (done) {
    return (
      <Modal open onClose={onClose} title={title} size="lg">
        <ModalBody className="space-y-4 pt-2">
          <div data-receipt-done className="space-y-3">
            <p className="text-navy-800">
              קליטה <span className="ltr-nums">{done.receiptNumber}</span> · {done.storageLocationName}
            </p>
            <ul className="space-y-2">
              {done.lines.map((l) => (
                <li key={l.id} className="rounded-lg border border-navy-100 p-3">
                  <p className="font-semibold text-navy-950">
                    {l.modelName} · <span className="ltr-nums">{l.seatSizeLabel}</span> × <span className="ltr-nums">{l.quantity}</span>
                  </p>
                  <p className="ltr-nums text-navy-800" dir="ltr" data-receipt-codes>
                    {assetCodeRanges(l.chairs.map((c) => c.assetNumber))}
                  </p>
                </li>
              ))}
            </ul>
            {done.requestsNotified > 0 ? (
              <p className="rounded-lg bg-teal-50 p-3 text-teal-950 ring-1 ring-teal-200 ring-inset" data-receipt-notified>
                {done.requestsNotified === 1 ? 'מי שביקש/ה את הכיסא קיבל/ה הודעה' : `${done.requestsNotified} מבקשים קיבלו הודעה`} בפעמון: "הכיסא שהוזמן הגיע".
              </p>
            ) : null}
            <p className="text-navy-700">הכיסאות זמינים במחסן. כדאי להדביק על כל כיסא את הברקוד שלו.</p>
          </div>
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            סגירה
          </button>
          <button type="button" className={buttonClass('primary')} data-autofocus onClick={() => navigate(`/labels?chairs=${done.chairIds.join(',')}`)}>
            <Printer aria-hidden="true" className="size-5" />
            הדפסת ברקודים
          </button>
        </ModalFooter>
      </Modal>
    );
  }

  const models = catalogs.data?.models ?? [];
  const sizes = catalogs.data?.seatSizes ?? [];
  const total = quantities.reduce((s, q) => s + countInput(q), 0);
  const lineNames = order ? order.lines.map((l) => `${l.modelName} · ${l.seatSizeLabel}`) : [];

  const serialInputs = (index: number) => {
    const count = countInput(quantities[index] ?? '0');
    if (count === 0) return null;
    return (
      <fieldset key={index} className="space-y-2">
        {order ? <legend className="font-medium text-navy-900">{lineNames[index]}</legend> : null}
        <div className="grid gap-2 sm:grid-cols-3">
          {Array.from({ length: count }, (_, i) => (
            <input
              key={i}
              aria-label={`מספר סידורי לכיסא ${i + 1}${order ? ` – ${lineNames[index]}` : ''}`}
              value={serials[index]?.[i] ?? ''}
              onChange={(e) => setSerials((all) => all.map((list, j) => (j === index ? Object.assign([...list], { [i]: e.target.value }) : list)))}
              className={`${inputClass} ltr-nums`}
              dir="ltr"
              autoComplete="off"
              placeholder={`כיסא ${i + 1}`}
            />
          ))}
        </div>
      </fieldset>
    );
  };

  return (
    <Modal open onClose={onClose} title={title} size="lg">
      <form onSubmit={onSubmit} noValidate className={modalFormClass}>
        <ModalBody className="space-y-5 pt-2">
          <ReceiptScanButton onRead={applyReceipt} />
          {receipt ? (
            <ReceiptFilledBanner suggestion={receipt.suggestion}>
              {receipt.notes.map((n) => (
                <p key={n} data-receipt-note>
                  {n}
                </p>
              ))}
              {receipt.file ? <ReceiptKeptNote what="הקליטה" onRemove={() => setReceipt({ ...receipt, file: null })} /> : null}
            </ReceiptFilledBanner>
          ) : null}
          {order ? (
            <fieldset className="space-y-3" data-invalid={errors.lines ? 'true' : undefined}>
              <legend className="mb-1 text-lg font-bold text-navy-950">כמה הגיעו?</legend>
              {order.lines.map((l, i) => (
                <div key={l.id} data-receive-line={i} className="flex flex-wrap items-end gap-3 rounded-lg border border-navy-200 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-navy-950">
                      {l.modelName} · <span className="ltr-nums">{l.seatSizeLabel}</span>
                    </p>
                    <p className="text-sm text-navy-600">
                      הוזמנו <span className="ltr-nums">{l.quantity}</span> · כבר התקבלו <span className="ltr-nums">{l.received}</span>
                    </p>
                  </div>
                  <div className="w-32">
                    <Field label="הגיעו עכשיו" error={errors[`lines.${i}.quantity`] || undefined}>
                      {(p) => (
                        <input
                          {...p}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={MAX_CHAIRS_PER_RECEIPT}
                          value={quantities[i]}
                          onChange={(e) => {
                            setQuantities((q) => q.map((v, j) => (j === i ? e.target.value : v)));
                            clear(`lines.${i}.quantity`);
                            clear('lines');
                          }}
                          className={`${inputClass} ltr-nums`}
                        />
                      )}
                    </Field>
                  </div>
                </div>
              ))}
              {errors.lines ? <p className="text-sm font-medium text-red-700">{errors.lines}</p> : null}
            </fieldset>
          ) : (
            <>
              <fieldset>
                <legend className="mb-2 font-medium text-navy-900">
                  מאיפה הגיעו הכיסאות?{' '}
                  <span className="text-red-700" aria-hidden="true">
                    *
                  </span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {(['donation', 'other'] as const).map((s) => (
                    <label
                      key={s}
                      className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border-2 px-4 font-medium ${source === s ? 'border-teal-700 bg-teal-50' : 'border-navy-200 bg-white hover:bg-navy-50'}`}
                    >
                      <input type="radio" name="receipt-source" className="size-5 accent-teal-700" checked={source === s} onChange={() => setSource(s)} />
                      {s === 'donation' ? 'תרומה' : 'אחר'}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="דגם" required error={errors.modelId || undefined}>
                  {(p) => (
                    <select
                      {...p}
                      value={modelId}
                      onChange={(e) => {
                        setModelId(e.target.value);
                        clear('modelId');
                      }}
                      className={inputClass}
                    >
                      <option value="">בחירה</option>
                      {models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="מידה" required error={errors.seatSizeId || undefined}>
                  {(p) => (
                    <select
                      {...p}
                      value={seatSizeId}
                      onChange={(e) => {
                        setSeatSizeId(e.target.value);
                        clear('seatSizeId');
                      }}
                      className={inputClass}
                    >
                      <option value="">בחירה</option>
                      {sizes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {formatSeatSize(s)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="כמות" required error={errors.quantity || undefined}>
                  {(p) => (
                    <input
                      {...p}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_CHAIRS_PER_RECEIPT}
                      value={quantities[0]}
                      onChange={(e) => {
                        setQuantities([e.target.value]);
                        clear('quantity');
                      }}
                      className={`${inputClass} ltr-nums`}
                    />
                  )}
                </Field>
              </div>
            </>
          )}

          <StorageChoice
            legend="לאיזה מחסן?"
            value={storageLocationId}
            onChange={(id) => {
              setStorage(id);
              clear('storageLocationId');
            }}
            error={errors.storageLocationId || null}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="תאריך קליטה" required error={errors.receivedOn || undefined}>
              {(p) => (
                <input
                  {...p}
                  type="date"
                  value={receivedOn}
                  onChange={(e) => {
                    setReceivedOn(e.target.value);
                    clear('receivedOn');
                  }}
                  className={inputClass}
                />
              )}
            </Field>
            <Field
              label={!order && source === 'other' ? 'מאיפה הגיעו? (חובה)' : 'הערה'}
              required={!order && source === 'other'}
              error={errors.note || undefined}
            >
              {(p) => (
                <input
                  {...p}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    clear('note');
                  }}
                  className={inputClass}
                  autoComplete="off"
                />
              )}
            </Field>
          </div>

          {total > 0 ? (
            <details className="rounded-lg border border-navy-200 p-3" data-serials>
              <summary className="cursor-pointer font-medium text-navy-900">מספרים סידוריים (רשות)</summary>
              <div className="mt-3 space-y-4">{quantities.map((_, i) => serialInputs(i))}</div>
            </details>
          ) : null}

          {confirm ? (
            <div
              role="alert"
              data-receive-confirm={confirm.kind}
              className="space-y-3 rounded-lg bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-300 ring-inset"
            >
              <p>{confirm.message}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={buttonClass('primary')}
                  disabled={receive.isPending}
                  onClick={() => {
                    const next = { ...allowed, [confirm.kind]: true };
                    setAllowed(next);
                    void submit(next);
                  }}
                >
                  {confirm.kind === 'over' ? 'לקלוט בכל זאת' : 'להמשיך בכל זאת'}
                </button>
                <button type="button" className={buttonClass('secondary')} onClick={() => setConfirm(null)}>
                  חזרה לתיקון
                </button>
              </div>
            </div>
          ) : null}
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
          <button type="submit" className={buttonClass('primary')} disabled={receive.isPending || Boolean(confirm)}>
            {receive.isPending ? 'קולטים…' : total > 0 ? `קליטת ${total === 1 ? 'כיסא אחד' : `${total} כיסאות`}` : 'קליטה'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
