import { ordersForRequest, type ChairRequestView } from '@galgalook/shared';
import { useState, type ReactNode } from 'react';
import { ApiError } from '../../api/http.ts';
import { useChangeRequestStatus } from '../../api/chairRequests.ts';
import { useOrders } from '../../api/orders.ts';
import { useCan } from '../../auth/useCan.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass } from '../../components/ui.ts';
import { formatDate } from '../../lib/format.ts';
import { LineText } from '../orders/OrderParts.tsx';

const NONE = 'none';

/**
 * Marking a request "הוזמן" (Phase 5a): which order is it in? Active orders, those with a line of
 * exactly the request's model + size first (the first of them is chosen), or "ללא הזמנה במערכת".
 * Nothing is saved before "סימון 'הוזמן'".
 */
export function OrderPickDialog({ request, onClose }: { request: ChairRequestView; onClose: () => void }) {
  const canOrders = useCan('orders.manage');
  const orders = useOrders({ status: 'active' }, canOrders);
  const change = useChangeRequestStatus();
  const toast = useToast();
  const options = orders.data ? ordersForRequest(orders.data, request) : [];
  const [picked, setPicked] = useState<string | null>(null);
  // Until the user picks: the first matching order, else none.
  const value = picked ?? options.find((o) => o.matches)?.id ?? NONE;

  const submit = async () => {
    try {
      const saved = await change.mutateAsync({ id: request.id, status: 'ordered', orderId: value === NONE ? null : value });
      toast.show(saved.order ? `הבקשה סומנה "הוזמן" – הזמנה ${saved.order.orderNumber}` : 'הבקשה סומנה "הוזמן"', 'success');
      onClose();
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.', 'error');
    }
  };

  const choice = (id: string, content: ReactNode) => (
    <label
      key={id}
      data-order-choice={id === NONE ? 'none' : id}
      className={`flex cursor-pointer items-start gap-3 rounded-lg border-2 px-3 py-2 ${
        value === id ? 'border-teal-700 bg-teal-50' : 'border-navy-200 bg-white hover:bg-navy-50'
      }`}
    >
      <input type="radio" name="order" className="mt-1 size-5 shrink-0 accent-teal-700" checked={value === id} onChange={() => setPicked(id)} />
      <span className="min-w-0 flex-1">{content}</span>
    </label>
  );

  return (
    <Modal open onClose={onClose} title='סימון "הוזמן"' size="lg">
      <ModalBody className="space-y-4 pt-2">
        <p className="text-navy-800">
          בקשה של {request.patient.displayName}: {request.modelName} · <span className="ltr-nums">{request.seatSizeLabel}</span>
        </p>
        {canOrders && orders.isPending ? (
          <LoadingState label="טוען הזמנות…" />
        ) : (
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium text-navy-900">באיזו הזמנה?</legend>
            {options.map((o) =>
              choice(
                o.id,
                <>
                  <span className="flex flex-wrap items-center gap-x-2 font-semibold text-navy-950">
                    הזמנה <span className="ltr-nums">{o.orderNumber}</span> · {o.supplier.name}
                    <span className="ltr-nums font-normal text-navy-700">· {formatDate(o.orderedOn)}</span>
                    {o.matches ? (
                      <span className="rounded-full bg-teal-100 px-2 py-0.5 text-sm font-medium text-teal-900" data-order-matches>
                        יש בה {request.modelName} · <span className="ltr-nums">{request.seatSizeLabel}</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="flex flex-wrap gap-x-3 text-sm text-navy-700">
                    {o.lines.map((l) => (
                      <LineText key={l.id} line={l} />
                    ))}
                  </span>
                </>,
              ),
            )}
            {choice(NONE, <span className="font-semibold text-navy-950">ללא הזמנה במערכת</span>)}
            {canOrders && orders.isSuccess && options.length === 0 ? (
              <p className="text-sm text-navy-600">אין הזמנות פתוחות. אפשר ליצור הזמנה במסך "ספירת מלאי והזמנות".</p>
            ) : null}
          </fieldset>
        )}
      </ModalBody>
      <ModalFooter>
        <button type="button" className={buttonClass('secondary')} onClick={onClose}>
          ביטול
        </button>
        <button type="button" className={buttonClass('primary')} onClick={() => void submit()} disabled={change.isPending}>
          סימון "הוזמן"
        </button>
      </ModalFooter>
    </Modal>
  );
}
