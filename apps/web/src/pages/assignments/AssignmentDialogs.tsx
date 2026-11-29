import {
  attachNameLabelReminder,
  moveNameLabelReminder,
  removeNameLabelReminder,
  type AssignmentResult,
  type Condition,
} from '@galgalook/shared';
import { ArrowRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useAssignChair, useReplaceChair, useReturnChair } from '../../api/assignments.ts';
import { ApiError } from '../../api/http.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass } from '../../components/ui.ts';
import { ConditionChoice, DialogAlert, NoteField, StorageChoice } from './AssignmentFields.tsx';
import { useCanOfferNameLabel } from './useCanOfferNameLabel.ts';
import { ChairPicker, PatientPicker, type PickedChair, type PickedPatient } from './Pickers.tsx';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');

function Summary({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-navy-50 p-3 text-lg text-navy-950">{children}</p>;
}

type Flow = 'assign' | 'return' | 'replace';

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
 * "שיוך": one side is fixed (the chair from its page, or the patient from theirs);
 * the user picks the other, then confirms. Nothing is saved before "שיוך".
 */
export function AssignDialog({ chair, patient, onClose }: { chair?: PickedChair; patient?: PickedPatient; onClose: () => void }) {
  const assign = useAssignChair();
  const [pickedChair, setPickedChair] = useState<PickedChair | null>(chair ?? null);
  const [pickedPatient, setPickedPatient] = useState<PickedPatient | null>(patient ?? null);
  const [step, setStep] = useState<'pick' | 'confirm'>('pick');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const doneToast = useDoneToast();

  const title = chair ? `שיוך ${chair.assetCode} למטופל/ת` : `שיוך כיסא ל${patient?.displayName ?? ''}`;
  const ready = pickedChair && pickedPatient;

  const submit = async () => {
    if (!pickedChair || !pickedPatient) return;
    setError(null);
    try {
      const done = await assign.mutateAsync({ wheelchairId: pickedChair.id, patientId: pickedPatient.id, note });
      doneToast('assign', done);
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Modal open onClose={onClose} title={title} size="lg">
      {step === 'pick' ? (
        <>
          <ModalBody>
            {chair ? <PatientPicker selected={pickedPatient} onSelect={setPickedPatient} /> : <ChairPicker selected={pickedChair} onSelect={setPickedChair} />}
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button type="button" className={buttonClass('primary')} disabled={!ready} onClick={() => setStep('confirm')}>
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
            <NoteField label="הערה" value={note} onChange={setNote} hint="ההערה תישמר בהיסטוריה של הכיסא ושל המטופל/ת." />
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
  return { fields, values, showMissing: () => setMissing(true) };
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
}: {
  patient: PickedPatient;
  oldChair: { id: string; assetCode: string };
  onClose: () => void;
}) {
  const replace = useReplaceChair();
  const doneToast = useDoneToast();
  const { fields, values, showMissing } = useReturnFields(`לאיזה מחסן הכיסא הקודם (${oldChair.assetCode}) חוזר?`);
  const [step, setStep] = useState<'pick' | 'old'>('pick');
  const [newChair, setNewChair] = useState<PickedChair | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!newChair) return;
    if (!values) return showMissing();
    setError(null);
    try {
      const done = await replace.mutateAsync({ patientId: patient.id, input: { ...values, wheelchairId: newChair.id } });
      doneToast('replace', done);
      onClose();
    } catch (e) {
      setError(errorText(e));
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
            <ChairPicker selected={newChair} onSelect={setNewChair} />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button type="button" className={buttonClass('primary')} disabled={!newChair} onClick={() => setStep('old')}>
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
