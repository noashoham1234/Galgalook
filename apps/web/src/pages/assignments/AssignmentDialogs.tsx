import {
  attachNameLabelReminder,
  moveNameLabelReminder,
  removeNameLabelReminder,
  urgencyLabel,
  type AssignmentResult,
  type Condition,
  type PatientActiveRequest,
  type TransferResult,
} from '@galgalook/shared';
import { ArrowRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useAssignChair, useReplaceChair, useReturnChair, useTransferChair } from '../../api/assignments.ts';
import { usePatientActiveRequest } from '../../api/chairRequests.ts';
import { useCan } from '../../auth/useCan.ts';
import { ApiError } from '../../api/http.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass } from '../../components/ui.ts';
import { ConditionChoice, DialogAlert, NoteField, StorageChoice } from './AssignmentFields.tsx';
import { RequestDialog } from '../requests/RequestParts.tsx';
import { useCanOfferNameLabel } from './useCanOfferNameLabel.ts';
import { ChairPicker, PatientPicker, type PickedChair, type PickedPatient } from './Pickers.tsx';
import { focusFirstError } from '../../lib/focusError.ts';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');

function Summary({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-navy-50 p-3 text-lg text-navy-950">{children}</p>;
}

type Flow = 'assign' | 'return' | 'replace' | 'transfer';

/** How long a message with a name-label reminder stays (decided 2026-11-29). */
const LABEL_TOAST_MS = 8000;

/**
 * After saving: ONE temporary message (closes by itself after 8 s, or with X) with
 * what was done and what to do with the name label – which belongs to the PATIENT
 * and moves with them (decided 2026-11-29):
 * - assign, first chair ever → "הדפסת מדבקת שם" button (computers);
 * - assign, had a chair before → "להדביק את מדבקת השם…" (+ "המדבקה אבדה?" on computers);
 * - replace → "להעביר את מדבקת השם… מהכיסא A לכיסא B" (+ "המדבקה אבדה?");
 * - return → "יש להסיר את מדבקת השם…".
 */
function useDoneToast() {
  const toast = useToast();
  const navigate = useNavigate();
  const canPrint = useCanOfferNameLabel();
  return (flow: Flow, r: AssignmentResult | TransferResult) => {
    const name = r.patientDisplayName;
    const printLabel = () => navigate(`/labels?patients=${r.patientId}`);
    const lost = canPrint ? { label: 'המדבקה אבדה? הדפסת מדבקה חדשה', onClick: printLabel, variant: 'link' as const } : undefined;
    if (flow === 'assign') {
      const message = `הכיסא ${r.assetCode} שויך ל${name}`;
      if (!r.firstChair) toast.show(message, 'success', { details: attachNameLabelReminder(name, r.assetCode!), action: lost, durationMs: LABEL_TOAST_MS });
      else if (canPrint)
        toast.show(message, 'success', {
          details: `ל${name} עדיין אין מדבקת שם.`,
          action: { label: 'הדפסת מדבקת שם', onClick: printLabel, variant: 'button' },
          durationMs: LABEL_TOAST_MS,
        });
      else toast.show(message, 'success');
    } else if (flow === 'return' && r.returned) {
      toast.show(`הכיסא ${r.returned.assetCode} הוחזר ל${r.returned.storageName}`, 'success', {
        details: removeNameLabelReminder(name, r.returned.assetCode),
        durationMs: LABEL_TOAST_MS,
      });
    } else if (flow === 'transfer' && 'fromPatient' in r) {
      // The chair carries the first patient's label: it comes off. The second patient's label goes on
      // (moved from their old chair, or printed for a first chair).
      const lines = [removeNameLabelReminder(r.fromPatient.displayName, r.assetCode!)];
      if (r.returned) lines.push(moveNameLabelReminder(name, r.returned.assetCode, r.assetCode!));
      else if (r.firstChair) lines.push(`ל${name} עדיין אין מדבקת שם.`);
      else lines.push(attachNameLabelReminder(name, r.assetCode!));
      toast.show(`הכיסא ${r.assetCode} עבר מ${r.fromPatient.displayName} ל${name}`, 'success', {
        details: lines.join('\n'),
        action: r.firstChair && canPrint ? { label: 'הדפסת מדבקת שם', onClick: printLabel, variant: 'button' } : lost,
        durationMs: LABEL_TOAST_MS,
      });
    } else if (flow === 'replace' && r.returned) {
      toast.show(`הכיסא של ${name} הוחלף ל-${r.assetCode}`, 'success', {
        details: moveNameLabelReminder(name, r.returned.assetCode, r.assetCode!),
        action: lost,
        durationMs: LABEL_TOAST_MS,
      });
    }
  };
}

/**
 * The patient has an active chair request (4d): ask to mark it "התקבל" with this
 * chair (checked by default), and warn mildly when the chair is not the requested
 * model + size. A suggestion only – the decision is the user's.
 */
function RequestQuestion({
  request,
  chair,
  receive,
  onReceive,
}: {
  request: PatientActiveRequest;
  chair: { modelName: string; seatSizeLabel: string };
  receive: boolean;
  onReceive: (v: boolean) => void;
}) {
  const matches = chair.modelName === request.modelName && chair.seatSizeLabel === request.seatSizeLabel;
  return (
    <div className="space-y-2 rounded-lg border border-navy-200 p-3">
      <p className="text-navy-800">
        למטופל/ת יש בקשה פתוחה לכיסא <strong>{request.modelName}</strong> · <span className="ltr-nums">{request.seatSizeLabel}</span> (
        {urgencyLabel(request.urgency)}).
      </p>
      {matches ? null : (
        <p role="note" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950 ring-1 ring-amber-200">
          הדגם או המידה של הכיסא שנבחר שונים מהבקשה. אפשר להמשיך.
        </p>
      )}
      <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-navy-900">
        <input type="checkbox" className="size-5 accent-teal-700" checked={receive} onChange={(e) => onReceive(e.target.checked)} />
        לסמן את הבקשה כ"התקבל"
      </label>
    </div>
  );
}

/**
 * "שיוך": one side is fixed (the chair from its page, or the patient from theirs);
 * the user picks the other, then confirms. Nothing is saved before "שיוך".
 */
export function AssignDialog({ chair, patient, onClose }: { chair?: PickedChair; patient?: PickedPatient; onClose: () => void }) {
  // Both given (a chair dropped on a patient on the board): straight to the confirmation.
  const preset = Boolean(chair && patient);
  const assign = useAssignChair();
  const [receive, setReceive] = useState(true);
  const [pickedChair, setPickedChair] = useState<PickedChair | null>(chair ?? null);
  const [pickedPatient, setPickedPatient] = useState<PickedPatient | null>(patient ?? null);
  const [step, setStep] = useState<'pick' | 'confirm'>(preset ? 'confirm' : 'pick');
  const [pickTried, setPickTried] = useState(false);
  const activeRequest = usePatientActiveRequest(pickedPatient?.id);
  const canRequest = useCan('requests.create');
  /** "אין כיסא מתאים? בקשה לכיסא": the assign dialog gives way to the request form (model + size from the filters). */
  const [requesting, setRequesting] = useState<{ modelId: string; seatSizeId: string } | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const doneToast = useDoneToast();

  const title = preset ? 'אישור שיוך' : chair ? `שיוך ${chair.assetCode} למטופל/ת` : `שיוך כיסא ל${patient?.displayName ?? ''}`;
  const ready = pickedChair && pickedPatient;

  const submit = async () => {
    if (!pickedChair || !pickedPatient) return;
    setError(null);
    try {
      const done = await assign.mutateAsync({
        wheelchairId: pickedChair.id,
        patientId: pickedPatient.id,
        note,
        receiveRequestId: activeRequest.data && receive ? activeRequest.data.id : null,
      });
      doneToast('assign', done);
      onClose();
    } catch (e) {
      setError(errorText(e));
      focusFirstError();
    }
  };

  if (requesting && pickedPatient) {
    return <RequestDialog patient={pickedPatient} initialModelId={requesting.modelId} initialSeatSizeId={requesting.seatSizeId} onClose={onClose} />;
  }

  return (
    <Modal open onClose={onClose} title={title} size="lg">
      {step === 'pick' ? (
        <>
          <ModalBody>
            {chair ? (
              <PatientPicker selected={pickedPatient} onSelect={setPickedPatient} error={pickTried && !pickedPatient ? 'יש לבחור מטופל/ת' : null} />
            ) : (
              <ChairPicker
                selected={pickedChair}
                onSelect={setPickedChair}
                request={activeRequest.data ?? null}
                error={pickTried && !pickedChair ? 'יש לבחור כיסא' : null}
                // Only for a known patient without a request yet (a second one would be refused).
                onRequestChair={canRequest && pickedPatient && activeRequest.isSuccess && !activeRequest.data ? setRequesting : undefined}
              />
            )}
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button
              type="button"
              className={buttonClass('primary')}
              onClick={() => {
                if (ready) return setStep('confirm');
                setPickTried(true);
                focusFirstError();
              }}
            >
              המשך
            </button>
          </ModalFooter>
        </>
      ) : (
        <>
          <ModalBody className="space-y-4">
            <Summary>
              לשייך את <span className="ltr-nums font-bold">{pickedChair!.assetCode}</span> ({pickedChair!.modelName} ·{' '}
              <span className="ltr-nums">{pickedChair!.seatSizeLabel}</span>) ל<strong>{pickedPatient!.displayName}</strong> – מחלקת{' '}
              {pickedPatient!.departmentName}?
            </Summary>
            {activeRequest.data ? <RequestQuestion request={activeRequest.data} chair={pickedChair!} receive={receive} onReceive={setReceive} /> : null}
            <NoteField label="הערה" value={note} onChange={setNote} hint="ההערה תישמר בהיסטוריה של הכיסא ושל המטופל/ת." />
            <DialogAlert message={error} />
          </ModalBody>
          <ModalFooter>
            {preset ? (
              <button type="button" className={buttonClass('secondary')} onClick={onClose}>
                ביטול
              </button>
            ) : (
              <button type="button" className={buttonClass('secondary')} onClick={() => setStep('pick')}>
                <ArrowRight aria-hidden="true" className="size-5" />
                חזרה
              </button>
            )}
            <button type="button" className={buttonClass('primary')} disabled={assign.isPending} onClick={() => void submit()} data-autofocus>
              {assign.isPending ? 'משייכים…' : 'שיוך'}
            </button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}

/** Storage room + "הכיסא תקין" / "צריך תיקון" + note, with the field errors. */
function useReturnFields(storageLegend?: string) {
  const [storageId, setStorageId] = useState<string | null>(null);
  const [condition, setCondition] = useState<Condition | null>(null);
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const fields = (
    <>
      <StorageChoice value={storageId} onChange={setStorageId} error={missing && !storageId ? 'יש לבחור מחסן' : null} legend={storageLegend} />
      <ConditionChoice value={condition} onChange={setCondition} error={missing && !condition ? 'יש לבחור אם הכיסא תקין או צריך תיקון' : null} />
      <NoteField
        label={condition === 'in_repair' ? 'מה צריך לתקן?' : 'הערה'}
        value={note}
        onChange={setNote}
        hint="ההערה תישמר בהיסטוריה של הכיסא ושל המטופל/ת."
      />
    </>
  );
  const values = storageId && condition ? { storageLocationId: storageId, condition, note } : null;
  return { fields, values, showMissing: () => {
      setMissing(true);
      focusFirstError();
    },
  };
}

/** "החזרה למחסן": ends the assignment. Then the reminder to remove the name label. */
export function ReturnDialog({
  chair,
  patientDisplayName,
  onClose,
}: {
  chair: { id: string; assetCode: string };
  patientDisplayName: string;
  onClose: () => void;
}) {
  const returnChair = useReturnChair();
  const doneToast = useDoneToast();
  const { fields, values, showMissing } = useReturnFields();
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!values) return showMissing();
    setError(null);
    try {
      const done = await returnChair.mutateAsync({ wheelchairId: chair.id, input: values });
      doneToast('return', done);
      onClose();
    } catch (e) {
      setError(errorText(e));
      focusFirstError();
    }
  };

  return (
    <Modal open onClose={onClose} title={`החזרת ${chair.assetCode} למחסן`} size="lg">
      {(
        <>
          <ModalBody className="space-y-4">
            <p className="text-navy-800">
              הכיסא משויך ל<strong>{patientDisplayName}</strong>. אחרי ההחזרה השיוך יסתיים והכיסא יהיה במחסן שתבחרו.
            </p>
            {fields}
            <DialogAlert message={error} />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button type="button" className={buttonClass('primary')} disabled={returnChair.isPending} onClick={() => void submit()}>
              {returnChair.isPending ? 'מחזירים…' : 'החזרה'}
            </button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}

/**
 * "החלפת כיסא": pick the new chair, then say where the old one goes (like a
 * return). Both happen together on "החלפה".
 */
export function ReplaceDialog({
  patient,
  oldChair,
  onClose,
  initialNewChair,
}: {
  patient: PickedPatient;
  oldChair: { id: string; assetCode: string };
  onClose: () => void;
  /** Given when a free chair was dropped on the patient (board): straight to the old-chair step. */
  initialNewChair?: PickedChair;
}) {
  const replace = useReplaceChair();
  const activeRequest = usePatientActiveRequest(patient.id);
  const [receive, setReceive] = useState(true);
  const doneToast = useDoneToast();
  const { fields, values, showMissing } = useReturnFields(`לאיזה מחסן הכיסא הקודם (${oldChair.assetCode}) חוזר?`);
  const [step, setStep] = useState<'pick' | 'old'>(initialNewChair ? 'old' : 'pick');
  const [newChair, setNewChair] = useState<PickedChair | null>(initialNewChair ?? null);
  const [pickTried, setPickTried] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!newChair) return;
    if (!values) return showMissing();
    setError(null);
    try {
      const done = await replace.mutateAsync({
        patientId: patient.id,
        input: { ...values, wheelchairId: newChair.id, receiveRequestId: activeRequest.data && receive ? activeRequest.data.id : null },
      });
      doneToast('replace', done);
      onClose();
    } catch (e) {
      setError(errorText(e));
      focusFirstError();
    }
  };

  return (
    <Modal open onClose={onClose} title={`החלפת כיסא ל${patient.displayName}`} size="lg">
      {step === 'pick' ? (
        <>
          <ModalBody className="space-y-3">
            <p className="text-navy-800">
              1. בחירת הכיסא החדש. הכיסא הנוכחי (<span className="ltr-nums">{oldChair.assetCode}</span>) יחזור למחסן בשלב הבא.
            </p>
            <ChairPicker
              selected={newChair}
              onSelect={setNewChair}
              request={activeRequest.data ?? null}
              error={pickTried && !newChair ? 'יש לבחור כיסא חדש' : null}
            />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button
              type="button"
              className={buttonClass('primary')}
              onClick={() => {
                if (newChair) return setStep('old');
                setPickTried(true);
                focusFirstError();
              }}
            >
              המשך
            </button>
          </ModalFooter>
        </>
      ) : (
        <>
          <ModalBody className="space-y-4">
            <Summary>
              {patient.displayName} יקבל/תקבל את <span className="ltr-nums font-bold">{newChair!.assetCode}</span> ({newChair!.modelName} ·{' '}
              <span className="ltr-nums">{newChair!.seatSizeLabel}</span>).
            </Summary>
            {activeRequest.data ? <RequestQuestion request={activeRequest.data} chair={newChair!} receive={receive} onReceive={setReceive} /> : null}
            <p className="font-medium text-navy-900">
              2. הכיסא הקודם, <span className="ltr-nums">{oldChair.assetCode}</span>:
            </p>
            {fields}
            <DialogAlert message={error} />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={() => setStep('pick')}>
              <ArrowRight aria-hidden="true" className="size-5" />
              חזרה
            </button>
            <button type="button" className={buttonClass('primary')} disabled={replace.isPending} onClick={() => void submit()}>
              {replace.isPending ? 'מחליפים…' : 'החלפה'}
            </button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}

/**
 * "העברת הכיסא למטופל/ת אחר/ת" (assignment board, 4c): an assigned chair goes from
 * `from` to another patient. The confirmation says `from` is left without a chair;
 * if the target already has a chair it is a replacement, with the choice for that
 * old chair (storage room + fine / needs repair). Nothing is saved before "העברה".
 */
export function TransferDialog({
  chair,
  from,
  to: presetTo,
  onClose,
}: {
  chair: { id: string; assetCode: string; modelName: string; seatSizeLabel: string };
  from: { id: string; displayName: string };
  /** Given when the chair was dropped on a patient; otherwise the user picks one. */
  to?: PickedPatient;
  onClose: () => void;
}) {
  const transfer = useTransferChair();
  const doneToast = useDoneToast();
  const [to, setTo] = useState<PickedPatient | null>(presetTo ?? null);
  const [step, setStep] = useState<'pick' | 'confirm'>(presetTo ? 'confirm' : 'pick');
  const [pickTried, setPickTried] = useState(false);
  const oldChair = to?.currentChair ?? null;
  const { fields, values, showMissing } = useReturnFields(oldChair ? `לאיזה מחסן הכיסא הקודם של ${to?.displayName} (${oldChair.assetCode}) חוזר?` : undefined);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!to) return;
    if (oldChair && !values) return showMissing();
    setError(null);
    try {
      const done = await transfer.mutateAsync({
        wheelchairId: chair.id,
        toPatientId: to.id,
        storageLocationId: oldChair ? values!.storageLocationId : null,
        condition: oldChair ? values!.condition : null,
        note: oldChair ? values!.note : note,
      });
      doneToast('transfer', done);
      onClose();
    } catch (e) {
      setError(errorText(e));
      focusFirstError();
    }
  };

  return (
    <Modal open onClose={onClose} title={`העברת ${chair.assetCode} למטופל/ת אחר/ת`} size="lg">
      {step === 'pick' ? (
        <>
          <ModalBody>
            <PatientPicker selected={to} onSelect={setTo} mode="any" excludeId={from.id} error={pickTried && !to ? 'יש לבחור מטופל/ת' : null} />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button
              type="button"
              className={buttonClass('primary')}
              onClick={() => {
                if (to) return setStep('confirm');
                setPickTried(true);
                focusFirstError();
              }}
            >
              המשך
            </button>
          </ModalFooter>
        </>
      ) : (
        <>
          <ModalBody className="space-y-4">
            <Summary>
              להעביר את <span className="ltr-nums font-bold">{chair.assetCode}</span> ({chair.modelName} ·{' '}
              <span className="ltr-nums">{chair.seatSizeLabel}</span>) מ<strong>{from.displayName}</strong> ל<strong>{to!.displayName}</strong>?
            </Summary>
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
              {from.displayName} יישאר/תישאר בלי כיסא.
              {oldChair ? (
                <>
                  {' '}
                  ל{to!.displayName} כבר יש כיסא (<span className="ltr-nums">{oldChair.assetCode}</span>) – זו החלפה, והכיסא הזה יחזור למחסן.
                </>
              ) : null}
            </p>
            {oldChair ? fields : <NoteField label="הערה" value={note} onChange={setNote} hint="ההערה תישמר בהיסטוריה של הכיסא ושל המטופלים." />}
            <DialogAlert message={error} />
          </ModalBody>
          <ModalFooter>
            {presetTo ? (
              <button type="button" className={buttonClass('secondary')} onClick={onClose}>
                ביטול
              </button>
            ) : (
              <button type="button" className={buttonClass('secondary')} onClick={() => setStep('pick')}>
                <ArrowRight aria-hidden="true" className="size-5" />
                חזרה
              </button>
            )}
            <button type="button" className={buttonClass('primary')} disabled={transfer.isPending} onClick={() => void submit()} data-autofocus>
              {transfer.isPending ? 'מעבירים…' : 'העברה'}
            </button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}
