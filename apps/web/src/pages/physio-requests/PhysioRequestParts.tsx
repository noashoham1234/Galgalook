import {
  PHYSIO_REQUEST_LIMITS,
  PHYSIO_REQUEST_MESSAGES,
  PHYSIO_REQUEST_SOURCE_LABELS,
  PHYSIO_REQUEST_SOURCES,
  PHYSIO_REQUEST_STATUS_LABELS,
  waitingText,
  type PatientListItem,
  type PhysioRequestSource,
  type PhysioRequestStatus,
  type PhysioRequestView,
} from '@galgalook/shared';
import { Check, CheckCircle2, Clock, Hand, Inbox, MessageSquareText, Send, Users } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../api/http.ts';
import { usePatients } from '../../api/patients.ts';
import { useChangePhysioRequest, usePhysioRequests, useSendPhysioRequest } from '../../api/physioRequests.ts';
import { useCan } from '../../auth/useCan.ts';
import { Field } from '../../components/Field.tsx';
import { Modal, ModalBody, ModalFooter, modalFormClass } from '../../components/Modal.tsx';
import { SearchField } from '../../components/SearchField.tsx';
import { LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { focusFirstError } from '../../lib/focusError.ts';
import { formatDate } from '../../lib/format.ts';
import { PresenceTag } from '../patients/PresenceTag.tsx';

/** A request waiting more than this many days is marked in orange. */
const LATE_DAYS = 3;

const STATUS_LOOK: Record<PhysioRequestStatus, { icon: typeof Inbox; className: string }> = {
  requested: { icon: Inbox, className: 'bg-amber-100 text-amber-900 ring-amber-300' },
  in_progress: { icon: Hand, className: 'bg-sky-100 text-sky-900 ring-sky-300' },
  done: { icon: CheckCircle2, className: 'bg-emerald-100 text-emerald-900 ring-emerald-300' },
};

/** The step in words + icon + color. */
export function PhysioStatusTag({ status }: { status: PhysioRequestStatus }) {
  const look = STATUS_LOOK[status];
  const Icon = look.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold ring-1 ${look.className}`} data-physio-status={status}>
      <Icon aria-hidden="true" className="size-4" />
      {PHYSIO_REQUEST_STATUS_LABELS[status]}
    </span>
  );
}

/** "מחכה 3 ימים" – orange after LATE_DAYS. */
export function WaitingTime({ request }: { request: PhysioRequestView }) {
  if (request.status === 'done') return null;
  const late = Date.now() - new Date(request.createdAt).getTime() > LATE_DAYS * 86_400_000;
  return (
    <span className={`inline-flex items-center gap-1 text-sm font-medium ${late ? 'text-orange-800' : 'text-navy-700'}`} data-waiting-time={late ? 'late' : 'ok'}>
      <Clock aria-hidden="true" className="size-4" />
      {waitingText(request.createdAt)}
    </span>
  );
}

/** One request: patient, step, who asked, the text, who sent it, and the buttons for physiotherapy. */
export function PhysioRequestRow({ request, showPatient = true, highlight = false }: { request: PhysioRequestView; showPatient?: boolean; highlight?: boolean }) {
  const canHandle = useCan('physioRequests.handle');
  const change = useChangePhysioRequest();
  const toast = useToast();
  const [finishing, setFinishing] = useState(false);
  const r = request;
  // mutateAsync: the row may leave the list (refreshed) before the answer – the message must still come.
  const take = async () => {
    try {
      await change.mutateAsync({ id: r.id, status: 'in_progress' });
      toast.show('סומן "בטיפול".', 'success');
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.', 'error');
    }
  };
  return (
    <li className={`space-y-2 px-4 py-4 sm:px-6 ${highlight ? 'bg-teal-50' : ''}`} data-physio-request={r.number} data-highlight={highlight ? '' : undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <PhysioStatusTag status={r.status} />
        {showPatient ? (
          <Link to={`/patients/${r.patient.id}`} className="text-lg font-bold text-navy-950 underline-offset-2 hover:underline">
            {r.patient.displayName}
          </Link>
        ) : null}
        {showPatient ? <span className="text-navy-700">· מחלקת {r.patient.departmentName}</span> : null}
        {showPatient ? <PresenceTag presence={r.patient.presence} /> : null}
        <WaitingTime request={r} />
      </div>
      <p className="flex items-center gap-1.5 text-sm text-navy-700">
        <Users aria-hidden="true" className="size-4" />
        פנה/תה: {PHYSIO_REQUEST_SOURCE_LABELS[r.source]}
      </p>
      <p className="whitespace-pre-line text-navy-900" data-physio-content>
        {r.content}
      </p>
      <p className="text-sm text-navy-600" data-physio-sent-by>
        נשלח על ידי {r.createdBy.fullName} · <span className="ltr-nums">{formatDate(r.createdAt)}</span>
        {r.takenBy && r.status !== 'done' ? ` · בטיפול: ${r.takenBy}` : ''}
      </p>
      {r.status === 'done' ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-950" data-physio-done>
          טופל על ידי {r.doneBy} · <span className="ltr-nums">{formatDate(r.doneAt!)}</span>
          {r.doneNote ? <span className="mt-1 block whitespace-pre-line text-navy-900">{r.doneNote}</span> : null}
        </p>
      ) : null}
      {canHandle && r.status !== 'done' ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {r.status === 'requested' ? (
            <button type="button" className={buttonClass('primary', 'min-h-12')} disabled={change.isPending} onClick={() => void take()} data-physio-take>
              <Hand aria-hidden="true" className="size-5" />
              קיבלתי – בטיפול
            </button>
          ) : null}
          <button
            type="button"
            className={buttonClass(r.status === 'requested' ? 'secondary' : 'primary', 'min-h-12')}
            onClick={() => setFinishing(true)}
            data-physio-finish
          >
            <Check aria-hidden="true" className="size-5" />
            טופל
          </button>
        </div>
      ) : null}
      {finishing ? <DoneDialog request={r} onClose={() => setFinishing(false)} /> : null}
    </li>
  );
}

/** "טופל" with a short note on what was done (optional). */
function DoneDialog({ request, onClose }: { request: PhysioRequestView; onClose: () => void }) {
  const change = useChangePhysioRequest();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  // mutateAsync: once "טופל" the row leaves the open list and this dialog with it – the message still comes.
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await change.mutateAsync({ id: request.id, status: 'done', note });
      toast.show('סומן "טופל".', 'success');
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'השמירה נכשלה. נסו שוב.');
    }
  };
  return (
    <Modal open onClose={onClose} title={`טופל – ${request.patient.displayName}`}>
      <form onSubmit={(e) => void submit(e)} noValidate className={modalFormClass}>
        <ModalBody className="space-y-4 pt-2">
          <Field label="מה נעשה? (רשות)" error={error ?? undefined}>
            {(p) => (
              <textarea
                {...p}
                rows={3}
                maxLength={PHYSIO_REQUEST_LIMITS.noteMax}
                className={inputClass}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                data-physio-note
              />
            )}
          </Field>
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary', 'min-h-12')} disabled={change.isPending} data-physio-done-save>
            <Check aria-hidden="true" className="size-5" />
            טופל
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

/**
 * "שם המטופל/ת" (2026-12-14): typing finds the patient by itself – one match is chosen and shown under
 * the field (name + department); a choice is asked only for several matches; nothing found → fix it.
 */
function PatientByName({ chosen, onChosen, error }: { chosen: PatientListItem | null; onChosen: (p: PatientListItem | null) => void; error: string | null }) {
  const [q, setQ] = useState<string | undefined>(undefined);
  const search = q && q.length >= 2 ? q : undefined;
  const patients = usePatients({ q: search, status: 'all' });
  const matches = search && patients.isFetchedAfterMount ? (patients.data ?? []) : [];
  const single = matches.length === 1 ? matches[0]! : null;
  // One match: chosen by itself; the text changed: the choice goes with it.
  useEffect(() => {
    if (!search) onChosen(null);
    else if (single) onChosen(single);
    else if (chosen && !matches.some((m) => m.id === chosen.id)) onChosen(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, single?.id, matches.length]);
  let result: ReactNode = null;
  if (!search) result = null;
  else if (patients.isFetching && !patients.isFetchedAfterMount) result = <LoadingState label="מחפשים…" />;
  else if (single)
    result = (
      <p className="flex flex-wrap items-center gap-2 rounded-lg bg-teal-50 px-3 py-2 font-medium text-teal-950" data-physio-patient-found>
        <Check aria-hidden="true" className="size-5" />
        {single.displayName} · מחלקת {single.departmentName}
        <PresenceTag presence={single.presence} />
      </p>
    );
  else if (matches.length > 1)
    result = (
      <fieldset className="space-y-2" data-physio-patient-choose>
        <legend className="mb-1 font-medium text-navy-900">נמצאו כמה מטופלים. איזה/איזו?</legend>
        {matches.slice(0, 8).map((p) => {
          const on = chosen?.id === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChosen(p)}
              className={`flex min-h-12 w-full items-center gap-2 rounded-xl border-2 px-3 py-2 text-start ${on ? 'border-teal-700 bg-teal-50' : 'border-navy-100 bg-white hover:border-navy-300'}`}
              data-physio-patient-option={p.displayName}
            >
              {on ? <Check aria-hidden="true" className="size-5 shrink-0 text-teal-800" /> : null}
              <span className="font-semibold text-navy-950">{p.displayName}</span>
              <span className="text-navy-700">· מחלקת {p.departmentName}</span>
              <PresenceTag presence={p.presence} />
            </button>
          );
        })}
      </fieldset>
    );
  else result = <p className="font-medium text-amber-900" data-physio-patient-none>לא נמצא/ה מטופל/ת בשם הזה. כדאי לבדוק את האיות.</p>;
  return (
    <div className="space-y-2" data-invalid={error ? 'true' : undefined}>
      <SearchField label="שם המטופל/ת" placeholder="שם משפחה ושם פרטי" value={q} onChange={setQ} />
      {result}
      {error ? (
        <p role="alert" className="font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** "פנייה לפיזיותרפיה" (management): the patient, who asked, the text → "שליחה". */
export function SendPhysioRequestDialog({ onClose, patient: given }: { onClose: () => void; patient?: PatientListItem }) {
  const send = useSendPhysioRequest();
  const toast = useToast();
  const [patient, setPatient] = useState<PatientListItem | null>(given ?? null);
  const [source, setSource] = useState<PhysioRequestSource | null>(null);
  const [content, setContent] = useState('');
  const [errors, setErrors] = useState<{ patient?: string; source?: string; content?: string; form?: string }>({});
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = {
      patient: patient ? undefined : PHYSIO_REQUEST_MESSAGES.patientRequired,
      source: source ? undefined : PHYSIO_REQUEST_MESSAGES.sourceRequired,
      content: content.trim() ? undefined : PHYSIO_REQUEST_MESSAGES.contentRequired,
    };
    setErrors(next);
    if (next.patient || next.source || next.content) {
      requestAnimationFrame(() => focusFirstError());
      return;
    }
    send.mutate(
      { patientId: patient!.id, source: source!, content },
      {
        onSuccess: () => {
          toast.show('הפנייה נשלחה.', 'success');
          onClose();
        },
        onError: (err) => setErrors({ form: err instanceof ApiError ? err.message : 'השליחה נכשלה. נסו שוב.' }),
      },
    );
  };
  return (
    <Modal open onClose={onClose} title="פנייה לפיזיותרפיה" size="lg">
      <form onSubmit={submit} noValidate className={modalFormClass}>
        <ModalBody className="space-y-5 pt-2">
          {given ? (
            <p className="font-semibold text-navy-950" data-physio-patient-found>
              {given.displayName} · מחלקת {given.departmentName}
            </p>
          ) : (
            <PatientByName chosen={patient} onChosen={setPatient} error={errors.patient ?? null} />
          )}
          <fieldset data-invalid={errors.source ? 'true' : undefined} aria-invalid={errors.source ? true : undefined} tabIndex={-1}>
            <legend className="mb-2 font-medium text-navy-900">
              מי פנה <span aria-hidden="true" className="text-red-700">*</span>
            </legend>
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-2" data-physio-source>
              {PHYSIO_REQUEST_SOURCES.map((s) => {
                const on = source === s;
                return (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setSource(s)}
                    className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 px-3 font-medium ${on ? 'border-teal-700 bg-teal-50 text-teal-950' : 'border-navy-200 bg-white text-navy-900 hover:border-navy-300'}`}
                  >
                    {on ? <Check aria-hidden="true" className="size-5" /> : null}
                    {PHYSIO_REQUEST_SOURCE_LABELS[s]}
                  </button>
                );
              })}
            </div>
            {errors.source ? <p className="mt-1 font-medium text-red-700">{errors.source}</p> : null}
          </fieldset>
          <Field label="תוכן הבקשה" required error={errors.content}>
            {(p) => (
              <textarea
                {...p}
                rows={5}
                maxLength={PHYSIO_REQUEST_LIMITS.contentMax}
                className={inputClass}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                data-physio-content-field
              />
            )}
          </Field>
          {errors.form ? (
            <p role="alert" className="font-medium text-red-700">
              {errors.form}
            </p>
          ) : null}
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary', 'min-h-12')} disabled={send.isPending} data-physio-send>
            <Send aria-hidden="true" className="size-5" />
            שליחה
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

/** "פנייה פתוחה" (patient window / page): the open request's step and who handles it. */
export function OpenPhysioRequestTag({ patientId }: { patientId: string }) {
  const requests = usePhysioRequests({ tab: 'all', patientId });
  const open = (requests.data ?? []).find((r) => r.status !== 'done');
  if (!open) return null;
  return (
    <Link
      to="/physio-requests"
      className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-950 ring-1 ring-amber-300"
      data-physio-open-tag
    >
      <MessageSquareText aria-hidden="true" className="size-4" />
      פנייה פתוחה · {PHYSIO_REQUEST_STATUS_LABELS[open.status]}
      {open.takenBy ? ` (${open.takenBy})` : ''}
    </Link>
  );
}

/** "היסטוריית פניות" of a patient: every request with its dates and steps. */
export function PatientPhysioHistory({ patientId, folded = false }: { patientId: string; folded?: boolean }) {
  const requests = usePhysioRequests({ tab: 'all', patientId });
  const list = requests.data ?? [];
  if (folded) {
    // In the patient window: only when there are any, closed until clicked.
    if (list.length === 0) return null;
    return (
      <details className="rounded-xl border border-navy-100 p-3" data-physio-history>
        <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-bold text-navy-950">
          <MessageSquareText aria-hidden="true" className="size-5 text-teal-700" />
          היסטוריית פניות ({list.length})
        </summary>
        <ul className="-mx-3 divide-y divide-navy-100">
          {list.map((r) => (
            <PhysioRequestRow key={r.id} request={r} showPatient={false} />
          ))}
        </ul>
      </details>
    );
  }
  return (
    <section className={`${cardClass} p-4 sm:p-6`} data-physio-history>
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-navy-950">
        <MessageSquareText aria-hidden="true" className="size-5 text-teal-700" />
        היסטוריית פניות
      </h2>
      {requests.isPending ? (
        <LoadingState label="טוען…" />
      ) : list.length === 0 ? (
        <p className="text-navy-600">אין פניות.</p>
      ) : (
        <ul className="-mx-4 divide-y divide-navy-100 sm:-mx-6">
          {list.map((r) => (
            <PhysioRequestRow key={r.id} request={r} showPatient={false} />
          ))}
        </ul>
      )}
    </section>
  );
}
