import { attachNameLabelReminder, removeNameLabelReminder, type AssignmentResult, type Condition } from '@galgalook/shared';
import { ArrowRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useAssignChair, useReturnChair } from '../../api/assignments.ts';
import { useInstitutionSettings } from '../../api/institution.ts';
import { openMaintenanceForm } from '../repairs/maintenanceForm.ts';
import { usePatientActiveRequest } from '../../api/chairRequests.ts';
import { ApiError } from '../../api/http.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass } from '../../components/ui.ts';
import { ConditionChoice, DialogAlert, NoteField, StorageChoice } from './AssignmentFields.tsx';
import { useCanOfferNameLabel } from './useCanOfferNameLabel.ts';
import { ChainDialog } from './ChainDialog.tsx';
import { ChairPicker, PatientPicker, type PickedChair, type PickedPatient } from './Pickers.tsx';
import { RequestQuestion } from './RequestQuestion.tsx';
import { focusFirstError } from '../../lib/focusError.ts';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');

function Summary({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-navy-50 p-3 text-lg text-navy-950">{children}</p>;
}

type Flow = 'assign' | 'return';

/** How long a message with a name-label reminder stays (decided 2026-11-29). */
const LABEL_TOAST_MS = 8000;

/**
 * After saving: ONE temporary message (closes by itself after 8 s, or with X) with
 * what was done and what to do with the name label – which belongs to the PATIENT
 * and moves with them (decided 2026-11-29):
 * - assign, first chair ever → "הדפסת מדבקת שם" button (computers);
 * - assign, had a chair before → "להדביק את מדבקת השם…" (+ "המדבקה אבדה?" on computers);
 * (the transfer chain has its own message – ChainDialog).
 * - return → "יש להסיר את מדבקת השם…".
 */
function useDoneToast() {
  const toast = useToast();
  const navigate = useNavigate();
  const canPrint = useCanOfferNameLabel();
  const formUrl = useInstitutionSettings().data?.maintenanceFormUrl ?? null;
  return (flow: Flow, r: AssignmentResult) => {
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
        // "צריך תיקון": the maintenance team's form (4R-d), when its link is set.
        action:
          r.returned.condition === 'in_repair' && formUrl
            ? { label: 'פתיחת טופס התחזוקה', onClick: () => openMaintenanceForm(formUrl), variant: 'button' }
            : undefined,
        durationMs: LABEL_TOAST_MS,
      });
    }
  };
}

/**
 * "שיוך": one side is fixed (the chair from its page, or the patient from theirs);
 * the user picks the other, then confirms. Nothing is saved before "שיוך".
 */
export function AssignDialog({ chair, patient, onClose }: { chair?: PickedChair; patient?: PickedPatient; onClose: () => void }) {
  // For a patient (swipe, ⋮, patient page, board drop, bell): the transfer chain (2026-12-02).
  if (patient) return <ChainDialog patient={patient} initialChair={chair} onClose={onClose} />;
  return <AssignToPatientDialog chair={chair!} onClose={onClose} />;
}

/** From a chair page: an available chair, pick the patient (without a chair), confirm. Nothing is saved before "שיוך". */
function AssignToPatientDialog({ chair, onClose }: { chair: PickedChair; onClose: () => void }) {
  const assign = useAssignChair();
  const [receive, setReceive] = useState(true);
  const [pickedPatient, setPickedPatient] = useState<PickedPatient | null>(null);
  const [step, setStep] = useState<'pick' | 'confirm'>('pick');
  const [pickTried, setPickTried] = useState(false);
  const activeRequest = usePatientActiveRequest(pickedPatient?.id);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const doneToast = useDoneToast();

  const submit = async () => {
    if (!pickedPatient) return;
    setError(null);
    try {
      const done = await assign.mutateAsync({
        wheelchairId: chair.id,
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

  return (
    <Modal open onClose={onClose} title={`שיוך ${chair.assetCode} למטופל/ת`} size="lg">
      {step === 'pick' ? (
        <>
          <ModalBody>
            <PatientPicker selected={pickedPatient} onSelect={setPickedPatient} error={pickTried && !pickedPatient ? 'יש לבחור מטופל/ת' : null} />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button
              type="button"
              className={buttonClass('primary')}
              onClick={() => {
                if (pickedPatient) return setStep('confirm');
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
              לשייך את <span className="ltr-nums font-bold">{chair.assetCode}</span> ({chair.modelName} ·{' '}
              <span className="ltr-nums">{chair.seatSizeLabel}</span>) ל<strong>{pickedPatient!.displayName}</strong> – מחלקת{' '}
              {pickedPatient!.departmentName}?
            </Summary>
            {activeRequest.data ? <RequestQuestion request={activeRequest.data} chair={chair} receive={receive} onReceive={setReceive} /> : null}
            <NoteField label="הערה" value={note} onChange={setNote} />
            <DialogAlert message={error} />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={() => setStep('pick')}>
              <ArrowRight aria-hidden="true" className="size-5" />
              חזרה
            </button>
            <button type="button" className={buttonClass('primary')} disabled={assign.isPending} onClick={() => void submit()} data-autofocus>
              {assign.isPending ? 'משייכים…' : 'שיוך'}
            </button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}

/**
 * "שיוך כיסא זמני" (after the 4R review): the owner's PRIVATE chair is in repair, so they get an
 * available institution chair meanwhile. The private chair stays theirs; the temporary one is
 * tagged "זמני – הכיסא הפרטי בתיקון" and is returned when the private chair is back.
 */
export function TemporaryChairDialog({ patient, onClose }: { patient: PickedPatient; onClose: () => void }) {
  const assign = useAssignChair();
  const toast = useToast();
  const [chair, setChair] = useState<PickedChair | null>(null);
  const [step, setStep] = useState<'pick' | 'confirm'>('pick');
  const [pickTried, setPickTried] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!chair) return;
    setError(null);
    try {
      await assign.mutateAsync({ wheelchairId: chair.id, patientId: patient.id, note, receiveRequestId: null });
      toast.show(`הכיסא ${chair.assetCode} שויך ל${patient.displayName} ככיסא זמני`, 'success', {
        details: 'כשהכיסא הפרטי יחזור מתיקון, יוצע להחזיר את הכיסא הזמני למחסן.',
      });
      onClose();
    } catch (e) {
      setError(errorText(e));
      focusFirstError();
    }
  };

  return (
    <Modal open onClose={onClose} title={`כיסא זמני ל${patient.displayName}`} size="lg" fixedHeight={step === 'pick'}>
      {step === 'pick' ? (
        <>
          <ModalBody>
            <p className="mb-3 text-navy-800">הכיסא הפרטי בתיקון. בוחרים כיסא פנוי של המוסד לזמן התיקון.</p>
            <ChairPicker selected={chair} onSelect={setChair} error={pickTried && !chair ? 'יש לבחור כיסא' : null} />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button
              type="button"
              className={buttonClass('primary')}
              onClick={() => {
                if (chair) return setStep('confirm');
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
              לשייך את <span className="ltr-nums font-bold">{chair!.assetCode}</span> ({chair!.modelName} ·{' '}
              <span className="ltr-nums">{chair!.seatSizeLabel}</span>) ל<strong>{patient.displayName}</strong> ככיסא זמני?
            </Summary>
            <NoteField label="הערה" value={note} onChange={setNote} />
            <DialogAlert message={error} />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={() => setStep('pick')}>
              <ArrowRight aria-hidden="true" className="size-5" />
              חזרה
            </button>
            <button type="button" className={buttonClass('primary')} disabled={assign.isPending} onClick={() => void submit()} data-autofocus>
              {assign.isPending ? 'משייכים…' : 'שיוך כיסא זמני'}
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
  intro,
  onClose,
}: {
  chair: { id: string; assetCode: string };
  patientDisplayName: string;
  /** Replaces the first line (e.g. the temporary chair after "חזר מתיקון"). */
  intro?: string;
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
            <p className="text-navy-800" data-return-intro>
              {intro ?? (
                <>
                  הכיסא משויך ל<strong>{patientDisplayName}</strong>. אחרי ההחזרה השיוך יסתיים והכיסא יהיה במחסן שתבחרו.
                </>
              )}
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
 * "החלפת כיסא" (since 2026-12-02 the transfer chain): the new chair may be available or
 * someone else's; the old one goes to storage unless someone in the chain takes it.
 */
export function ReplaceDialog({
  patient,
  oldChair,
  onClose,
  initialNewChair,
}: {
  patient: PickedPatient;
  oldChair: NonNullable<PickedPatient['currentChair']>;
  onClose: () => void;
  /** Given when a chair was dropped on the patient (board) or chosen in the bell. */
  initialNewChair?: PickedChair;
}) {
  return <ChainDialog patient={{ ...patient, currentChair: oldChair }} initialChair={initialNewChair} onClose={onClose} />;
}
