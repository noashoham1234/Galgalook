import { assetCodeRanges, formatPrice, isActiveOrder, RECEIPT_SOURCE_LABELS, type OrderView, type ReceiptView, type SupplierView } from '@galgalook/shared';
import { FileSpreadsheet, PackagePlus, Pencil, Plus, Power, Printer } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../../api/http.ts';
import { useOrders, useReceipts, useSuppliers, useUpdateSupplier } from '../../api/orders.ts';
import { useCan } from '../../auth/useCan.ts';
import { ActionMenu } from '../../components/ActionMenu.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass } from '../../components/ui.ts';
import { formatDate } from '../../lib/format.ts';
import { LineText, OrderDialog, OrderStatusTag, SupplierDialog } from './OrderParts.tsx';
import { ReceiveDialog } from './ReceiveDialog.tsx';
import { DocumentButton } from './ReceiptParts.tsx';
import { ChairImportDialog } from './ChairImportDialog.tsx';
import { StocktakeList } from '../stocktake/StocktakeList.tsx';

type Tab = 'orders' | 'receiving' | 'stocktake' | 'suppliers';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'orders', label: 'הזמנות' },
  { id: 'receiving', label: 'קליטה' },
  { id: 'stocktake', label: 'ספירות מלאי' },
  { id: 'suppliers', label: 'ספקים' },
];

const waitingText = (n: number) => (n === 1 ? 'בקשה אחת ממתינה' : `${n} בקשות ממתינות`);

function OrderRow({ order, showPrices }: { order: OrderView; showPrices: boolean }) {
  const waiting = order.requests.filter((r) => r.status === 'ordered').length;
  return (
    <li data-order-row={order.orderNumber} className="relative flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 hover:bg-navy-50">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-950">
          {/* The whole row opens the order (stretched link). */}
          <Link to={`/orders/${order.id}`} className="after:absolute after:inset-0 hover:text-teal-700 hover:underline">
            הזמנה <span className="ltr-nums">{order.orderNumber}</span>
          </Link>
          <span className="font-normal text-navy-700">· {order.supplier.name}</span>
          <span className="ltr-nums font-normal whitespace-nowrap text-navy-700">· {formatDate(order.orderedOn)}</span>
          <OrderStatusTag status={order.status} />
        </p>
        <p className="flex flex-wrap gap-x-3 text-navy-800">
          {order.lines.map((l) => (
            <LineText key={l.id} line={l} />
          ))}
        </p>
        {waiting || (showPrices && order.totalPrice !== null && order.totalPrice !== undefined) ? (
          <p className="text-sm text-navy-600">
            {waiting ? waitingText(waiting) : null}
            {waiting && showPrices && order.totalPrice != null ? ' · ' : null}
            {showPrices && order.totalPrice != null ? <span className="ltr-nums">סה״כ {formatPrice(order.totalPrice)}</span> : null}
          </p>
        ) : null}
      </div>
    </li>
  );
}

function OrdersTab() {
  const orders = useOrders();
  const showPrices = useCan('orders.prices');
  if (orders.isPending) return <LoadingState label="טוען הזמנות…" />;
  if (orders.isError) return <ErrorState onRetry={() => void orders.refetch()} />;
  if (orders.data.length === 0) {
    return (
      <section className={cardClass}>
        <EmptyState title="עדיין אין הזמנות" description='הזמנה נוצרת בכפתור "הזמנה חדשה".' />
      </section>
    );
  }
  return (
    <section className={cardClass} aria-label="רשימת ההזמנות">
      <ul className="divide-y divide-navy-100" data-orders-list>
        {orders.data.map((o) => (
          <OrderRow key={o.id} order={o} showPrices={showPrices} />
        ))}
      </ul>
    </section>
  );
}

/** One receiving in the list: number, date, where from, storage room, what came and the codes. */
function ReceiptRow({ receipt: r }: { receipt: ReceiptView }) {
  const navigate = useNavigate();
  return (
    <li data-receipt-row={r.receiptNumber} className="flex flex-wrap items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-x-2 font-semibold text-navy-950">
          קליטה <span className="ltr-nums">{r.receiptNumber}</span>
          <span className="ltr-nums font-normal whitespace-nowrap text-navy-700">· {formatDate(r.receivedOn)}</span>
          <span className="font-normal text-navy-700">
            ·{' '}
            {r.order ? (
              <Link to={`/orders/${r.order.id}`} className="underline underline-offset-2 hover:text-teal-700">
                הזמנה <span className="ltr-nums">{r.order.orderNumber}</span> · {r.order.supplierName}
              </Link>
            ) : (
              RECEIPT_SOURCE_LABELS[r.source]
            )}
          </span>
          <span className="font-normal text-navy-700">· {r.storageLocationName}</span>
        </p>
        <p className="flex flex-wrap gap-x-3 text-navy-800">
          {r.lines.map((l) => (
            <LineText key={l.id} line={l} />
          ))}
        </p>
        <p className="ltr-nums text-sm text-navy-600" dir="ltr">
          {assetCodeRanges(r.lines.flatMap((l) => l.chairs.map((c) => c.assetNumber)))}
        </p>
        {r.note ? <p className="text-sm text-navy-700">הערה: {r.note}</p> : null}
      </div>
      {r.documentIds.length ? <DocumentButton id={r.documentIds[0]!} label={`קבלה – קליטה ${r.receiptNumber}`} /> : null}
      <button type="button" className={buttonClass('secondary')} onClick={() => navigate(`/labels?chairs=${r.chairIds.join(',')}`)}>
        <Printer aria-hidden="true" className="size-5" />
        הדפסת ברקודים
      </button>
    </li>
  );
}

/** "קליטה": orders still waiting for chairs (each with "קליטה") and the latest receivings. */
function ReceivingTab({ onReceive }: { onReceive: (order: OrderView) => void }) {
  const orders = useOrders({ status: 'active' });
  const receipts = useReceipts();
  return (
    <div className="space-y-6">
      <section className={cardClass} aria-labelledby="waiting-orders">
        <h2 id="waiting-orders" className="border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
          הזמנות שממתינות לכיסאות
        </h2>
        {orders.isPending ? (
          <LoadingState label="טוען הזמנות…" />
        ) : orders.isError ? (
          <ErrorState onRetry={() => void orders.refetch()} />
        ) : orders.data.length === 0 ? (
          <p className="px-4 py-3 text-navy-700">אין הזמנות פתוחות. כיסאות שהגיעו בלי הזמנה נקלטים בכפתור "קליטה בלי הזמנה".</p>
        ) : (
          <ul className="divide-y divide-navy-100" data-waiting-orders>
            {orders.data
              .filter((o) => isActiveOrder(o.status))
              .map((o) => (
                <li key={o.id} data-waiting-order={o.orderNumber} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-950">
                      <Link to={`/orders/${o.id}`} className="hover:text-teal-700 hover:underline">
                        הזמנה <span className="ltr-nums">{o.orderNumber}</span>
                      </Link>
                      <span className="font-normal text-navy-700">· {o.supplier.name}</span>
                      <OrderStatusTag status={o.status} />
                    </p>
                    <p className="text-sm text-navy-700">
                      התקבלו <span className="ltr-nums">{o.totalReceived}</span> מתוך <span className="ltr-nums">{o.totalQuantity}</span>
                    </p>
                  </div>
                  <button type="button" className={buttonClass('primary')} onClick={() => onReceive(o)}>
                    <PackagePlus aria-hidden="true" className="size-5" />
                    קליטה
                  </button>
                </li>
              ))}
          </ul>
        )}
      </section>
      <section className={cardClass} aria-labelledby="latest-receipts">
        <h2 id="latest-receipts" className="border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
          קליטות אחרונות
        </h2>
        {receipts.isPending ? (
          <LoadingState label="טוען קליטות…" />
        ) : receipts.isError ? (
          <ErrorState onRetry={() => void receipts.refetch()} />
        ) : receipts.data.length === 0 ? (
          <p className="px-4 py-3 text-navy-700">עדיין לא נקלטו כיסאות.</p>
        ) : (
          <ul className="divide-y divide-navy-100" data-receipts-list>
            {receipts.data.map((r) => (
              <ReceiptRow key={r.id} receipt={r} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const ordersText = (s: SupplierView) =>
  s.totalOrders === 0 ? 'אין הזמנות' : s.openOrders === 0 ? `${s.totalOrders} הזמנות, אין פתוחות` : `${s.openOrders} פתוחות מתוך ${s.totalOrders} הזמנות`;

function SuppliersTab({ onEdit }: { onEdit: (s: SupplierView) => void }) {
  const suppliers = useSuppliers();
  const update = useUpdateSupplier();
  const toast = useToast();
  const setActive = async (s: SupplierView, active: boolean) => {
    try {
      await update.mutateAsync({ id: s.id, input: { active } });
      toast.show(active ? `הספק "${s.name}" הופעל מחדש` : `הספק "${s.name}" הושבת. ההזמנות שלו נשארות, אבל אי אפשר לבחור אותו להזמנה חדשה.`, 'success');
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.', 'error');
    }
  };
  if (suppliers.isPending) return <LoadingState label="טוען ספקים…" />;
  if (suppliers.isError) return <ErrorState onRetry={() => void suppliers.refetch()} />;
  if (suppliers.data.length === 0) {
    return (
      <section className={cardClass}>
        <EmptyState title="עדיין אין ספקים" description='ספק נוסף בכפתור "הוספת ספק".' />
      </section>
    );
  }
  return (
    <section className={cardClass} aria-label="רשימת הספקים">
      <ul className="divide-y divide-navy-100" data-suppliers-list>
        {suppliers.data.map((s) => (
          <li key={s.id} data-supplier-row={s.name} className={`flex items-center gap-3 px-4 py-3 ${s.active ? '' : 'opacity-75'}`}>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-950">
                {s.name}
                {s.active ? null : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-sm font-normal text-slate-700 ring-1 ring-slate-300 ring-inset">מושבת</span>
                )}
              </p>
              {s.contactName || s.phone ? (
                <p className="text-navy-700">
                  {s.contactName}
                  {s.contactName && s.phone ? ' · ' : null}
                  {s.phone ? (
                    <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`} dir="ltr" className="ltr-nums underline-offset-2 hover:underline">
                      {s.phone}
                    </a>
                  ) : null}
                </p>
              ) : null}
              <p className="text-sm text-navy-600">{ordersText(s)}</p>
            </div>
            <ActionMenu
              label={`פעולות עבור ${s.name}`}
              items={[
                { label: 'עריכה', icon: Pencil, onSelect: () => onEdit(s) },
                s.active
                  ? {
                      label: 'השבתה',
                      icon: Power,
                      danger: true,
                      onSelect: () => void setActive(s, false),
                    }
                  : {
                      label: 'הפעלה מחדש',
                      icon: Power,
                      onSelect: () => void setActive(s, true),
                    },
              ]}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * "ספירת מלאי והזמנות" (Phase 5a / 5b; physio manager and management): tabs "הזמנות", "קליטה" and "ספקים".
 * "ספירות מלאי" (5d) joins as a tab when it is built. The tab is in the address.
 */
export function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const tab: Tab = asked === 'suppliers' || asked === 'receiving' || asked === 'stocktake' ? asked : 'orders';
  const [dialog, setDialog] = useState<
    { kind: 'order' } | { kind: 'supplier'; supplier: SupplierView | null } | { kind: 'receive'; order: OrderView | null } | { kind: 'import' } | null
  >(null);
  const setTab = (next: Tab) => setParams(next === 'orders' ? {} : { tab: next }, { replace: true });
  const tabClass = (active: boolean) =>
    `min-h-11 border-b-2 px-4 font-medium ${active ? 'border-teal-600 text-teal-800' : 'border-transparent text-navy-600 hover:text-navy-900'}`;

  return (
    <>
      <PageHeader
        title="ספירת מלאי והזמנות"
        actions={
          tab === 'orders' ? (
            <button type="button" className={buttonClass('primary')} onClick={() => setDialog({ kind: 'order' })}>
              <Plus aria-hidden="true" className="size-5" />
              הזמנה חדשה
            </button>
          ) : tab === 'receiving' ? (
            <>
              <button type="button" className={buttonClass('secondary')} onClick={() => setDialog({ kind: 'import' })}>
                <FileSpreadsheet aria-hidden="true" className="size-5" />
                ייבוא כיסאות מקובץ
              </button>
              <button type="button" className={buttonClass('primary')} onClick={() => setDialog({ kind: 'receive', order: null })}>
                <PackagePlus aria-hidden="true" className="size-5" />
                קליטה בלי הזמנה
              </button>
            </>
          ) : tab === 'suppliers' ? (
            <button type="button" className={buttonClass('primary')} onClick={() => setDialog({ kind: 'supplier', supplier: null })}>
              <Plus aria-hidden="true" className="size-5" />
              הוספת ספק
            </button>
          ) : null
        }
      />
      <div role="tablist" aria-label="ספירת מלאי והזמנות" className="mb-5 flex gap-2 border-b border-navy-100">
        {TABS.map((t, index) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            className={tabClass(tab === t.id)}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              // RTL: the left arrow goes to the next tab, the right arrow to the previous.
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              const next = TABS[(index + (e.key === 'ArrowLeft' ? 1 : TABS.length - 1)) % TABS.length]!;
              setTab(next.id);
              document.getElementById(`tab-${next.id}`)?.focus();
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'orders' ? (
          <OrdersTab />
        ) : tab === 'stocktake' ? (
          <StocktakeList />
        ) : tab === 'receiving' ? (
          <ReceivingTab onReceive={(order) => setDialog({ kind: 'receive', order })} />
        ) : (
          <SuppliersTab onEdit={(supplier) => setDialog({ kind: 'supplier', supplier })} />
        )}
      </div>
      {dialog?.kind === 'order' ? <OrderDialog order={null} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'supplier' ? <SupplierDialog supplier={dialog.supplier} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'receive' ? <ReceiveDialog order={dialog.order} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'import' ? <ChairImportDialog onClose={() => setDialog(null)} /> : null}
    </>
  );
}
