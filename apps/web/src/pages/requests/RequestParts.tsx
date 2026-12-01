import {
  ACTIVE_REQUEST_STATUSES,
  canChangeRequestStatus,
  formatSeatSize,
  REQUEST_STATUS_LABELS,
  type ChairRequestStatus,
  type ChairRequestView,
} from '@galgalook/shared';
import { Ban, CheckCircle2, ClipboardList, Truck } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { useChangeRequestStatus, useCreateChairRequest } from '../../api/chairRequests.ts';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { useCan } from '../../auth/useCan.ts';
import { useAuth } from '../../auth/useAuth.ts';
import { ActionMenu, type ActionMenuItem } from '../../components/ActionMenu.tsx';
import { ConfirmDialog, Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, inputClass } from '../../components/ui.ts';
import { formatDate } from '../../lib/format.ts';
import { DialogAlert, NoteField } from '../assignments/AssignmentFields.tsx';
import { PatientPicker, type PickedPatient } from '../assignments/Pickers.tsx';

const statusStyle: Record<ChairRequestStatus, string> = {
  open: 'bg-sky-50 text-sky-900 ring-sky-200',
  ordered: 'bg-violet-50 text-violet-900 ring-violet-200',
  received: 'bg-teal-50 text-teal-900 ring-teal-200',
  cancelled: 'bg-slate-100 text-slate-700 ring-slate-300',
};

/** The request status as text + color (never color alone). */
export function RequestStatusTag({ status }: { status: ChairRequestStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ring-inset ${statusStyle[status]}`}>
      {REQUEST_STATUS_LABELS[status]}
    </span>
  );
}

export function UrgentTag() {
  return <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-sm font-bold text-red-800 ring-1 ring-red-200 ring-inset">דחוף</span>;
}

/**
 * "בקשה לכיסא": patient (fixed from the patient page, or chosen), model, size,
 * "דחוף", note. The server refuses a patient who left or one with an active request.
 */
export function RequestDialog({ patient, onClose }: { patient?: PickedPatient; onClose: () => void }) {
  const catalogs = useCatalogs();
  const create = useCreateChairRequest();
  const toast = useToast();
  const [picked, setPicked] = useState<PickedPatient | null>(patient ?? null);
  const [modelId, setModelId] = useState('');
  const [seatSizeId, setSeatSizeId] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { model: useId(), size: useId() };

  const submit = async () => {
    if (!picked || !modelId || !seatSizeId) return setMissing(true);
    setError(null);
    try {
      await create.mutateAsync({ patientId: picked.id, modelId, seatSizeId, urgent, note });
      toast.show(`הבקשה לכיסא עבור ${picked.displayName} נשמרה`, 'success');
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'השמירה נכשלה. נסו שוב.');
    }
  };

  const select = (id: string, label: string, value: string, onChange: (v: string) => void, options: Array<[string, string]>, placeholder: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium text-navy-900">
        {label} <span className="text-red-700" aria-hidden="true">*</span>
      </label>
      <select id={id} className={inputClass} value={value} aria-invalid={missing && !value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{placeholder}</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      {missing && !value ? <p className="text-sm font-medium text-red-700">{`יש לבחור ${label}`}</p> : null}
    </div>
  );

  return (
    <Modal open onClose={onClose} title={patient ? `בקשה לכיסא עבור ${patient.displayName}` : 'בקשה לכיסא'} size="lg">
      <ModalBody className="space-y-4">
        {patient ? null : (
          <div className="space-y-1">
            <PatientPicker selected={picked} onSelect={setPicked} mode="any" />
            {missing && !picked ? <p className="text-sm font-medium text-red-700">יש לבחור מטופל/ת</p> : null}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {select(ids.model, 'דגם', modelId, setModelId, (catalogs.data?.models ?? []).map((m) => [m.id, m.name]), 'בחרו דגם')}
          {select(ids.size, 'מידה', seatSizeId, setSeatSizeId, (catalogs.data?.seatSizes ?? []).map((s) => [s.id, formatSeatSize(s)]), 'בחרו מידה')}
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-navy-900">
          <input type="checkbox" className="size-5 accent-red-700" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
          דחוף
        </label>
        <NoteField label="הערה" value={note} onChange={setNote} />
        <DialogAlert message={error} />
      </ModalBody>
      <ModalFooter>
        <button type="button" className={buttonClass('secondary')} onClick={onClose}>
          ביטול
        </button>
        <button type="button" className={buttonClass('primary')} disabled={create.isPending} onClick={() => void submit()}>
          {create.isPending ? 'שומרים…' : 'שליחת הבקשה'}
        </button>
      </ModalFooter>
    </Modal>
  );
}

const ACTION_WORDS: Record<Exclude<ChairRequestStatus, 'open'>, { label: string; done: string }> = {
  ordered: { label: 'סימון "הוזמן"', done: 'הבקשה סומנה "הוזמן"' },
  received: { label: 'סימון "התקבל"', done: 'הבקשה סומנה "התקבל"' },
  cancelled: { label: 'ביטול הבקשה', done: 'הבקשה בוטלה' },
};

/**
 * One request: patient, model · size, "דחוף", status, who asked and when, the
 * note, matching available chairs. Actions in ⋮ – only those the user may do:
 * the physio manager "הוזמן" / "התקבל" / ביטול, the requester only ביטול.
 */
export function RequestRow({ request: r, showPatient = true }: { request: ChairRequestView; showPatient?: boolean }) {
  const manager = useCan('requests.manage');
  const canCreate = useCan('requests.create');
  const auth = useAuth();
  const me = auth.status === 'authenticated' ? auth.user.id : null;
  const change = useChangeRequestStatus();
  const toast = useToast();
  const [confirmCancel, setConfirmCancel] = useState(false);

  const run = async (status: Exclude<ChairRequestStatus, 'open'>) => {
    try {
      await change.mutateAsync({ id: r.id, status });
      toast.show(ACTION_WORDS[status].done, 'success');
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.', 'error');
    }
  };
  const items: ActionMenuItem[] = [];
  if (manager && canChangeRequestStatus(r.status, 'ordered')) items.push({ label: ACTION_WORDS.ordered.label, icon: Truck, onSelect: () => void run('ordered') });
  if (manager && canChangeRequestStatus(r.status, 'received')) items.push({ label: ACTION_WORDS.received.label, icon: CheckCircle2, onSelect: () => void run('received') });
  if ((manager || (canCreate && r.requestedBy.id === me)) && canChangeRequestStatus(r.status, 'cancelled'))
    items.push({ label: ACTION_WORDS.cancelled.label, icon: Ban, danger: true, onSelect: () => setConfirmCancel(true) });
  const active = (ACTIVE_REQUEST_STATUSES as readonly string[]).includes(r.status);

  return (
    <li data-request-row={r.patient.displayName} className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-950">
          {showPatient ? (
            <Link to={`/patients/${r.patient.id}`} className="hover:text-teal-700 hover:underline">
              {r.patient.displayName}
            </Link>
          ) : (
            <span>
              {r.modelName} · <span className="ltr-nums">{r.seatSizeLabel}</span>
            </span>
          )}
          {r.urgent ? <UrgentTag /> : null}
          <RequestStatusTag status={r.status} />
        </p>
        {showPatient ? <p className="text-navy-700">מחלקת {r.patient.departmentName}</p> : null}
        <p className="text-sm text-navy-600">
          {/* Each part keeps its "·" and date together, so a line never ends with a dangling dot. */}
          <span>ביקש/ה {r.requestedBy.fullName}</span>{' '}
          <span className="whitespace-nowrap">
            · <span className="ltr-nums">{formatDate(r.createdAt)}</span>
          </span>
          {r.statusChangedAt && r.statusChangedBy ? (
            <>
              {' '}
              <span>
                · {REQUEST_STATUS_LABELS[r.status]} על ידי {r.statusChangedBy}
              </span>{' '}
              <span className="whitespace-nowrap">
                · <span className="ltr-nums">{formatDate(r.statusChangedAt)}</span>
              </span>
            </>
          ) : null}
        </p>
        {r.note ? <p className="text-navy-800">הערה: {r.note}</p> : null}
        {active && r.matchingAvailable > 0 ? (
          <Link
            to={`/wheelchairs?status=available&model=${r.modelId}&size=${r.seatSizeId}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-800 underline underline-offset-2"
          >
            <ClipboardList aria-hidden="true" className="size-4" />
            {r.matchingAvailable === 1 ? 'יש כיסא פנוי מתאים' : `${r.matchingAvailable} כיסאות פנויים מתאימים`}
          </Link>
        ) : null}
      </div>
      {items.length ? <ActionMenu label={`פעולות לבקשה של ${r.patient.displayName}`} items={items} /> : null}
      <ConfirmDialog
        open={confirmCancel}
        title="ביטול הבקשה"
        message={`לבטל את הבקשה לכיסא ${r.modelName} · ${r.seatSizeLabel} עבור ${r.patient.displayName}?`}
        confirmLabel="ביטול הבקשה"
        cancelLabel="חזרה"
        confirmVariant="danger"
        onConfirm={() => {
          setConfirmCancel(false);
          void run('cancelled');
        }}
        onCancel={() => setConfirmCancel(false)}
      />
    </li>
  );
}
