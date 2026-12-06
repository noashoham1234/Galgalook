import { formatPrice, isActiveOrder, linkedRequestsText } from '@galgalook/shared';
import { ArrowRight, Ban, PackagePlus, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/http.ts';
import { useOrder } from '../../api/orders.ts';
import { useCan } from '../../auth/useCan.ts';
import { ActionMenu } from '../../components/ActionMenu.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { buttonClass, cardClass } from '../../components/ui.ts';
import { formatDate, formatDateTime } from '../../lib/format.ts';
import { RequestStatusTag, UrgencyTag } from '../requests/RequestParts.tsx';
import { CancelOrderDialog, OrderDialog, OrderStatusTag } from './OrderParts.tsx';
import { ReceiveDialog } from './ReceiveDialog.tsx';
import { DocumentButton } from './ReceiptParts.tsx';

const backLink = (
  <Link to="/orders" className="mb-4 inline-flex min-h-11 items-center gap-1 text-navy-700 hover:text-teal-700">
    <ArrowRight aria-hidden="true" className="size-5" />
    חזרה להזמנות
  </Link>
);

/**
 * One order (Phase 5a): supplier, date, lines (quantity, received – 5b, prices for orders.prices),
 * the requests waiting for it, "עריכה" and ⋮ "ביטול הזמנה" while it still waits for chairs.
 */
export function OrderDetailPage() {
  const { id } = useParams();
  const order = useOrder(id);
  const showPrices = useCan('orders.prices');
  const [dialog, setDialog] = useState<'edit' | 'cancel' | 'receive' | null>(null);

  if (order.isPending)
    return (
      <>
        {backLink}
        <LoadingState label="טוען הזמנה…" />
      </>
    );
  if (order.isError) {
    return (
      <>
        {backLink}
        {order.error instanceof ApiError && order.error.status === 404 ? (
          <EmptyState title="ההזמנה לא נמצאה" description="ייתכן שהקישור שגוי." />
        ) : (
          <ErrorState onRetry={() => void order.refetch()} />
        )}
      </>
    );
  }

  const o = order.data;
  const active = isActiveOrder(o.status);
  const cell = 'px-3 py-2 text-start';
  const priced = showPrices && o.lines.some((l) => l.unitPrice != null);

  return (
    <>
      {backLink}
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            הזמנה <span className="ltr-nums">{o.orderNumber}</span>
            <OrderStatusTag status={o.status} />
          </span>
        }
        actions={
          o.status !== 'cancelled' ? (
            <>
              {/* Also after everything arrived: more than ordered can still be received (with a confirmation). */}
              <button type="button" className={buttonClass('primary')} onClick={() => setDialog('receive')}>
                <PackagePlus aria-hidden="true" className="size-5" />
                קליטת כיסאות
              </button>
              {active ? (
                <>
                  <button type="button" className={buttonClass('secondary')} onClick={() => setDialog('edit')}>
                    <Pencil aria-hidden="true" className="size-5" />
                    עריכה
                  </button>
                  <ActionMenu
                    label={`פעולות נוספות להזמנה ${o.orderNumber}`}
                    items={[
                      {
                        label: 'ביטול הזמנה',
                        icon: Ban,
                        danger: true,
                        onSelect: () => setDialog('cancel'),
                      },
                    ]}
                  />
                </>
              ) : null}
            </>
          ) : null
        }
      />

      <section className={`${cardClass} mb-6 p-4 sm:p-6`} aria-label="פרטי ההזמנה" data-order-facts>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-sm text-navy-600">ספק</dt>
            <dd className="font-semibold text-navy-950">{o.supplier.name}</dd>
          </div>
          <div>
            <dt className="text-sm text-navy-600">תאריך ההזמנה</dt>
            <dd className="ltr-nums font-semibold text-navy-950">{formatDate(o.orderedOn)}</dd>
          </div>
          <div>
            <dt className="text-sm text-navy-600">נוצרה על ידי</dt>
            <dd className="text-navy-950">
              {o.createdBy} · <span className="ltr-nums whitespace-nowrap">{formatDateTime(o.createdAt)}</span>
            </dd>
          </div>
          {o.note ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <dt className="text-sm text-navy-600">הערה</dt>
              <dd className="text-navy-950">{o.note}</dd>
            </div>
          ) : null}
          {o.cancelledAt ? (
            <div className="sm:col-span-2 lg:col-span-3" data-order-cancelled>
              <dt className="text-sm text-navy-600">בוטלה</dt>
              <dd className="text-navy-950">
                {o.cancelledBy} · <span className="ltr-nums whitespace-nowrap">{formatDateTime(o.cancelledAt)}</span>
                {o.cancelReason ? ` · ${o.cancelReason}` : null}
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section className={`${cardClass} mb-6`} aria-labelledby="order-lines">
        <h2 id="order-lines" className="border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
          מה הוזמן
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-navy-900" data-order-lines>
            <thead>
              <tr className="border-b border-navy-100 text-sm text-navy-600">
                <th scope="col" className={cell}>
                  דגם · מידה
                </th>
                <th scope="col" className={cell}>
                  כמות
                </th>
                <th scope="col" className={cell}>
                  התקבלו
                </th>
                {priced ? (
                  <>
                    <th scope="col" className={cell}>
                      מחיר לכיסא
                    </th>
                    <th scope="col" className={cell}>
                      סה״כ
                    </th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {o.lines.map((l) => (
                <tr key={l.id}>
                  <th scope="row" className={`${cell} font-semibold whitespace-nowrap`}>
                    {l.modelName} · <span className="ltr-nums">{l.seatSizeLabel}</span>
                  </th>
                  <td className={`${cell} ltr-nums`}>{l.quantity}</td>
                  <td className={`${cell} ltr-nums`}>{l.received}</td>
                  {priced ? (
                    <>
                      <td className={`${cell} ltr-nums whitespace-nowrap`}>{l.unitPrice != null ? formatPrice(l.unitPrice) : '—'}</td>
                      <td className={`${cell} ltr-nums whitespace-nowrap`}>
                        {l.unitPrice != null ? formatPrice(Math.round(l.unitPrice * l.quantity * 100) / 100) : '—'}
                      </td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-navy-200 font-semibold">
                <th scope="row" className={cell}>
                  סה״כ
                </th>
                <td className={`${cell} ltr-nums`}>{o.totalQuantity}</td>
                <td className={`${cell} ltr-nums`}>{o.totalReceived}</td>
                {priced ? (
                  <>
                    <td className={cell} />
                    <td className={`${cell} ltr-nums whitespace-nowrap`} data-order-total>
                      {o.totalPrice != null ? formatPrice(o.totalPrice) : '—'}
                    </td>
                  </>
                ) : null}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section className={`${cardClass} mb-6`} aria-labelledby="order-receipts">
        <h2 id="order-receipts" className="border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
          קליטות
        </h2>
        {o.receipts.length === 0 ? (
          <p className="px-4 py-3 text-navy-700">עדיין לא נקלטו כיסאות מההזמנה הזו.</p>
        ) : (
          <ul className="divide-y divide-navy-100" data-order-receipts>
            {o.receipts.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-x-3 px-4 py-3 text-navy-800">
                <span className="font-semibold text-navy-950">
                  קליטה <span className="ltr-nums">{r.receiptNumber}</span>
                </span>
                <span className="ltr-nums">{formatDate(r.receivedOn)}</span>
                <span>
                  {r.totalChairs === 1 ? (
                    'כיסא אחד'
                  ) : (
                    <>
                      <span className="ltr-nums">{r.totalChairs}</span> כיסאות
                    </>
                  )}{' '}
                  · {r.storageLocationName}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {o.documents.length ? (
        <section className={`${cardClass} mb-6`} aria-labelledby="order-documents">
          <h2 id="order-documents" className="border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
            קבלות
          </h2>
          <ul className="flex flex-wrap gap-2 px-4 py-3" data-order-documents>
            {o.documents.map((d) => (
              <li key={d.id}>
                <DocumentButton
                  id={d.id}
                  mimeType={d.mimeType}
                  label={d.receiptNumber !== null ? `קבלה – קליטה ${d.receiptNumber}` : `קבלה – ${formatDate(d.createdAt)}`}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={cardClass} aria-labelledby="order-requests">
        <h2 id="order-requests" className="border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
          בקשות שמקושרות להזמנה
        </h2>
        {/* Saving the order marks open requests of its models "הוזמן" by itself (2026-12-06). */}
        <p className="border-b border-navy-100 px-4 py-2 font-medium text-navy-900" data-order-linked>
          {linkedRequestsText(o.requests.filter((r) => r.status === 'ordered').length)}
        </p>
        {o.requests.length === 0 ? (
          <p className="px-4 py-3 text-navy-700">אין בקשות שמקושרות להזמנה הזו. בקשות פתוחות של אותו דגם ומידה מסומנות "הוזמן" כשההזמנה נשמרת, ובקשה חדשה מצטרפת כשיש עוד מקום.</p>
        ) : (
          <ul className="divide-y divide-navy-100" data-order-requests>
            {o.requests.map((r) => (
              <li key={r.id} data-order-request={r.patient.displayName} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                <Link to={`/patients/${r.patient.id}`} className="font-semibold text-navy-950 hover:text-teal-700 hover:underline">
                  {r.patient.displayName}
                </Link>
                <span className="text-navy-700">מחלקת {r.patient.departmentName}</span>
                <span className="text-navy-800">
                  {r.modelName} · <span className="ltr-nums">{r.seatSizeLabel}</span>
                </span>
                <UrgencyTag urgency={r.urgency} />
                <RequestStatusTag status={r.status} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {dialog === 'edit' ? <OrderDialog order={o} onClose={() => setDialog(null)} /> : null}
      {dialog === 'cancel' ? <CancelOrderDialog order={o} onClose={() => setDialog(null)} /> : null}
      {dialog === 'receive' ? <ReceiveDialog order={o} onClose={() => setDialog(null)} /> : null}
    </>
  );
}
