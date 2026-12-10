import {
  ACTIVE_REQUEST_STATUSES,
  canChangeRequestStatus,
  formatSeatSize,
  REQUEST_STATUS_LABELS,
  URGENCY_DEFAULT,
  URGENCY_MAX,
  URGENCY_MIN,
  urgencyLabel,
  type ChairRequestStatus,
  type ChairRequestView,
  type PatientActiveRequest,
} from '@galgalook/shared';
import { Accessibility, ArrowRight, Ban, CheckCircle2, ClipboardList, Send, Truck } from 'lucide-react';
import { useCallback, useId, useState } from 'react';
import { Link } from 'react-router';
import { useChangeRequestStatus, useCreateChairRequest } from '../../api/chairRequests.ts';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { useCan } from '../../auth/useCan.ts';
import { useAuth } from '../../auth/useAuth.ts';
import { ActionMenu, type ActionMenuItem } from '../../components/ActionMenu.tsx';
import { ConfirmDialog, Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass } from '../../components/ui.ts';
import { focusFirstError } from '../../lib/focusError.ts';
import { formatDate } from '../../lib/format.ts';
import { DialogAlert, NoteField } from '../assignments/AssignmentFields.tsx';
import { type PickedPatient } from '../assignments/Pickers.tsx';
import { PatientChoiceList } from '../assignments/flow/PatientChoiceList.tsx';
import { Progress } from '../assignments/flow/Progress.tsx';
import { stepLabel } from '../assignments/flow/flowLogic.ts';
import { AppSelect } from '../../components/AppSelect.tsx';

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

/** Stronger color the higher the urgency (always with the number as text). */
function urgencyStyle(urgency: number): string {
  if (urgency >= 10) return 'bg-red-700 text-white ring-red-800 font-bold';
  if (urgency >= 8) return 'bg-red-100 text-red-900 ring-red-300 font-bold';
  if (urgency >= 6) return 'bg-amber-100 text-amber-950 ring-amber-300 font-semibold';
  if (urgency >= 4) return 'bg-amber-50 text-amber-900 ring-amber-200 font-medium';
  return 'bg-slate-100 text-slate-700 ring-slate-300 font-medium';
}

/** "דחיפות 8" – urgency 1 (not urgent) … 10 (very urgent). */
export function UrgencyTag({ urgency }: { urgency: number }) {
  return (
    <span data-urgency={urgency} className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-sm whitespace-nowrap ring-1 ring-inset ${urgencyStyle(urgency)}`}>
      {urgencyLabel(urgency)}
    </span>
  );
}

/** Urgency 1–10 as ten big radio buttons ("1 = לא דחוף", "10 = דחוף מאוד"); default 5. */
function UrgencyPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const values = Array.from({ length: URGENCY_MAX - URGENCY_MIN + 1 }, (_, i) => URGENCY_MIN + i);
  return (
    <fieldset>
      <legend className="mb-1 font-medium text-navy-900">דחיפות</legend>
      <p className="mb-2 text-sm text-navy-600">1 = לא דחוף, 10 = דחוף מאוד</p>
      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
        {values.map((n) => (
          <label
            key={n}
            className={`relative flex min-h-11 cursor-pointer items-center justify-center rounded-lg border-2 text-lg font-bold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-600 ${
              value === n ? 'border-teal-700 bg-teal-700 text-white' : 'border-navy-200 bg-white text-navy-800 hover:bg-navy-50'
            }`}
          >
            <input
              type="radio"
              name="request-urgency"
              className="absolute inset-0 cursor-pointer opacity-0"
              checked={value === n}
              onChange={() => onChange(n)}
              aria-label={n === URGENCY_MIN ? `${n} – לא דחוף` : n === URGENCY_MAX ? `${n} – דחוף מאוד` : String(n)}
            />
            {n}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * "בקשה לכיסא" in two steps (2026-12-01): 1. the patient (skipped when known – patient
 * page, or the assign dialog); 2. model, size, urgency 1–10 and a note. Model and size
 * may come filled in (from the filters of the chair picker). The server refuses a patient
 * who left or one with an active request.
 */
export function RequestDialog({
  patient,
  initialModelId = '',
  initialSeatSizeId = '',
  onClose,
}: {
  patient?: PickedPatient;
  initialModelId?: string;
  initialSeatSizeId?: string;
  onClose: () => void;
}) {
  const catalogs = useCatalogs();
  const create = useCreateChairRequest();
  const toast = useToast();
  const [step, setStep] = useState<'patient' | 'details'>(patient ? 'details' : 'patient');
  const [picked, setPicked] = useState<PickedPatient | null>(patient ?? null);
  const [pickTried, setPickTried] = useState(false);
  const [modelId, setModelId] = useState(initialModelId);
  const [seatSizeId, setSeatSizeId] = useState(initialSeatSizeId);
  const [urgency, setUrgency] = useState(URGENCY_DEFAULT);
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { model: useId(), size: useId() };

  const submit = async () => {
    if (!picked) return setStep('patient');
    if (!modelId || !seatSizeId) {
      setMissing(true);
      return focusFirstError();
    }
    setError(null);
    try {
      await create.mutateAsync({ patientId: picked.id, modelId, seatSizeId, urgency, note });
      toast.show(`הבקשה לכיסא עבור ${picked.displayName} נשלחה`, 'success');
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'השמירה נכשלה. נסו שוב.');
      focusFirstError();
    }
  };

  const select = (id: string, label: string, value: string, onChange: (v: string) => void, options: Array<[string, string]>, placeholder: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium text-navy-900">
        {label} <span className="text-red-700" aria-hidden="true">*</span>
      </label>
      <AppSelect
        id={id}
        value={value}
        aria-invalid={missing && !value}
        onChange={onChange}
        placeholder={placeholder}
        options={options.map(([v, text]) => ({ value: v, label: text }))}
      />
      {missing && !value ? <p className="text-sm font-medium text-red-700">{`יש לבחור ${label}`}</p> : null}
    </div>
  );

  // After the "one door" review (2026-12-09): ONE title – the question; "שלב 1 מתוך 2" only when the
  // patient is chosen here too; patient cards as in the assignment window; "הבא" / "שליחה".
  const twoSteps = !patient;
  const title = step === 'patient' ? 'לאיזה מטופל/ת הבקשה?' : 'איזה כיסא צריך?';
  return (
    <Modal open onClose={onClose} title={title} size="lg" fixedHeight={step === 'patient'}>
      {twoSteps ? <Progress label={stepLabel(step === 'patient' ? 1 : 2, 2)!} value={step === 'patient' ? 1 : 2} total={2} /> : null}
      {step === 'patient' ? (
        <>
          <ModalBody>
            <PatientChoiceList
              selected={null}
              onSelect={(p) => setPicked({ id: p.id, displayName: p.displayName, departmentName: p.departmentName })}
              error={pickTried && !picked ? 'יש לבחור מטופל/ת' : null}
              selectedId={picked?.id}
            />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary', 'min-h-12')} onClick={onClose}>
              ביטול
            </button>
            <button
              type="button"
              className={buttonClass('primary', 'min-h-12')}
              data-request-next
              onClick={() => {
                if (picked) return setStep('details');
                setPickTried(true);
                focusFirstError();
              }}
            >
              הבא
            </button>
          </ModalFooter>
        </>
      ) : (
        <>
          <ModalBody className="space-y-4">
            {picked ? (
              <p className="rounded-xl bg-navy-50 px-4 py-3 text-navy-950" data-request-patient>
                <span className="font-semibold">עבור:</span> {picked.displayName} · מחלקת {picked.departmentName}
              </p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              {select(ids.model, 'דגם', modelId, setModelId, (catalogs.data?.models ?? []).map((m) => [m.id, m.name]), 'בחרו דגם')}
              {select(ids.size, 'מידה', seatSizeId, setSeatSizeId, (catalogs.data?.seatSizes ?? []).map((s) => [s.id, formatSeatSize(s)]), 'בחרו מידה')}
            </div>
            <UrgencyPicker value={urgency} onChange={setUrgency} />
            <NoteField label="הערה" value={note} onChange={setNote} />
            <DialogAlert message={error} />
          </ModalBody>
          <ModalFooter>
            {patient ? (
              <button type="button" className={buttonClass('secondary', 'min-h-12')} onClick={onClose}>
                ביטול
              </button>
            ) : (
              <button type="button" className={buttonClass('secondary', 'min-h-12')} onClick={() => setStep('patient')}>
                <ArrowRight aria-hidden="true" className="size-5" />
                חזרה
              </button>
            )}
            <button type="button" className={buttonClass('primary', 'min-h-12')} disabled={create.isPending} onClick={() => void submit()}>
              {create.isPending ? 'שולחים…' : 'שליחה'}
            </button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}

const ACTION_WORDS: Record<Exclude<ChairRequestStatus, 'open'>, { label: string; done: string }> = {
  ordered: { label: 'סימון "הוזמן"', done: 'הבקשה סומנה "הוזמן"' },
  received: { label: 'סימון "התקבל"', done: 'הבקשה סומנה "התקבל"' },
  cancelled: { label: 'ביטול הבקשה', done: 'הבקשה בוטלה' },
};

/** May the current user cancel this request? The physio manager, or the physiotherapist who asked. */
function useCanCancel(requestedById: string): boolean {
  const manager = useCan('requests.manage');
  const canCreate = useCan('requests.create');
  const auth = useAuth();
  const me = auth.status === 'authenticated' ? auth.user.id : null;
  return manager || (canCreate && requestedById === me);
}

/** Changing a request's status with a toast; the cancel confirmation is part of it. */
function useStatusChange(id: string) {
  const change = useChangeRequestStatus();
  const toast = useToast();
  return async (status: Exclude<ChairRequestStatus, 'open'>): Promise<boolean> => {
    try {
      await change.mutateAsync({ id, status });
      toast.show(ACTION_WORDS[status].done, 'success');
      return true;
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.', 'error');
      return false;
    }
  };
}

function CancelConfirm({ open, what, onConfirm, onCancel }: { open: boolean; what: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <ConfirmDialog
      open={open}
      title="ביטול הבקשה"
      message={`לבטל את הבקשה לכיסא ${what}?`}
      confirmLabel="ביטול הבקשה"
      cancelLabel="חזרה"
      confirmVariant="danger"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

/**
 * One request: patient, model · size, urgency, status, who asked and when, the note,
 * matching available chairs. Actions in ⋮ – only those the user may do: the physio
 * manager "הוזמן" / "התקבל" / ביטול, the requester only ביטול.
 */
export function RequestRow({ request: r, showPatient = true, highlight = false }: { request: ChairRequestView; showPatient?: boolean; highlight?: boolean }) {
  // Opened from the bell ("לבקשה", 2026-12-08): scrolled into view and marked.
  const rowRef = useCallback((el: HTMLLIElement | null) => {
    if (el && highlight) el.scrollIntoView({ block: 'center' });
  }, [highlight]);
  const manager = useCan('requests.manage');
  const canCancel = useCanCancel(r.requestedBy.id);
  const run = useStatusChange(r.id);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const items: ActionMenuItem[] = [];
  if (manager && canChangeRequestStatus(r.status, 'ordered')) items.push({ label: ACTION_WORDS.ordered.label, icon: Truck, onSelect: () => void run('ordered') });
  if (manager && canChangeRequestStatus(r.status, 'received')) items.push({ label: ACTION_WORDS.received.label, icon: CheckCircle2, onSelect: () => void run('received') });
  if (canCancel && canChangeRequestStatus(r.status, 'cancelled'))
    items.push({ label: ACTION_WORDS.cancelled.label, icon: Ban, danger: true, onSelect: () => setConfirmCancel(true) });
  const active = (ACTIVE_REQUEST_STATUSES as readonly string[]).includes(r.status);

  return (
    <li
      ref={rowRef}
      data-request-row={r.patient.displayName}
      data-highlight={highlight ? 'true' : undefined}
      className={`flex items-start gap-3 px-4 py-3 ${highlight ? 'bg-teal-50 ring-2 ring-teal-600 ring-inset' : ''}`}
    >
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
          <UrgencyTag urgency={r.urgency} />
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
      <CancelConfirm
        open={confirmCancel}
        what={`${r.modelName} · ${r.seatSizeLabel} עבור ${r.patient.displayName}`}
        onConfirm={() => {
          setConfirmCancel(false);
          void run('cancelled');
        }}
        onCancel={() => setConfirmCancel(false)}
      />
    </li>
  );
}

/**
 * "נשלחה בקשה לכיסא" (2026-12-01): shown INSTEAD of "שיוך כיסא" for a patient without a chair
 * whose request nobody answered yet (no "הוזמן" / "התקבל" / "בוטלה", no "כיסא מתאים התפנה").
 * Opens the request details with "שיוך בכל זאת" and "ביטול הבקשה".
 */
export function RequestSentTag({
  request,
  patientName,
  onAssignAnyway,
}: {
  request: PatientActiveRequest;
  patientName: string;
  /** Not given = the user may not assign chairs (no "שיוך בכל זאת"). */
  onAssignAnyway?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-request-sent
        onClick={() => setOpen(true)}
        aria-label={`נשלחה בקשה לכיסא: ${request.modelName} ${request.seatSizeLabel}, ${urgencyLabel(request.urgency)} – פרטי הבקשה`}
        className="inline-flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border-2 border-sky-300 bg-sky-50 px-3 py-1.5 text-start text-sky-950 hover:bg-sky-100"
      >
        <Send aria-hidden="true" className="size-4 shrink-0" />
        <span className="font-semibold">נשלחה בקשה לכיסא</span>
        <span className="whitespace-nowrap">
          {request.modelName} · <span className="ltr-nums">{request.seatSizeLabel}</span>
        </span>
        <UrgencyTag urgency={request.urgency} />
      </button>
      {open ? (
        <RequestDetailsDialog
          request={request}
          patientName={patientName}
          onClose={() => setOpen(false)}
          onAssignAnyway={
            onAssignAnyway
              ? () => {
                  setOpen(false);
                  onAssignAnyway();
                }
              : undefined
          }
        />
      ) : null}
    </>
  );
}

/** A small "הוזמן" tag next to "שיוך כיסא" (the request was ordered). */
export function OrderedTag() {
  return <RequestStatusTag status="ordered" />;
}

function RequestDetailsDialog({
  request: r,
  patientName,
  onClose,
  onAssignAnyway,
}: {
  request: PatientActiveRequest;
  patientName: string;
  onClose: () => void;
  onAssignAnyway?: () => void;
}) {
  const canCancel = useCanCancel(r.requestedBy.id);
  const run = useStatusChange(r.id);
  const [confirmCancel, setConfirmCancel] = useState(false);
  return (
    <Modal open onClose={onClose} title={`הבקשה לכיסא עבור ${patientName}`}>
      <ModalBody className="space-y-3">
        <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-navy-950">
          {r.modelName} · <span className="ltr-nums">{r.seatSizeLabel}</span>
          <UrgencyTag urgency={r.urgency} />
          <RequestStatusTag status={r.status} />
        </p>
        <p className="text-navy-700">
          ביקש/ה {r.requestedBy.fullName}{' '}
          <span className="whitespace-nowrap">
            · <span className="ltr-nums">{formatDate(r.createdAt)}</span>
          </span>
        </p>
        {r.note ? <p className="text-navy-800">הערה: {r.note}</p> : null}
        <p className="rounded-lg bg-navy-50 p-3 text-navy-800">עוד אין תגובה לבקשה. אפשר לשייך כיסא בכל זאת, או לבטל את הבקשה.</p>
      </ModalBody>
      <ModalFooter>
        <button type="button" className={buttonClass('secondary')} onClick={onClose}>
          סגירה
        </button>
        {canCancel ? (
          <button type="button" className={buttonClass('danger')} onClick={() => setConfirmCancel(true)}>
            <Ban aria-hidden="true" className="size-5" />
            ביטול הבקשה
          </button>
        ) : null}
        {onAssignAnyway ? (
          <button type="button" className={buttonClass('primary')} onClick={onAssignAnyway} data-autofocus>
            <Accessibility aria-hidden="true" className="size-5" />
            שיוך בכל זאת
          </button>
        ) : null}
      </ModalFooter>
      <CancelConfirm
        open={confirmCancel}
        what={`${r.modelName} · ${r.seatSizeLabel} עבור ${patientName}`}
        onConfirm={() => {
          setConfirmCancel(false);
          void run('cancelled').then((ok) => {
            if (ok) onClose();
          });
        }}
        onCancel={() => setConfirmCancel(false)}
      />
    </Modal>
  );
}
