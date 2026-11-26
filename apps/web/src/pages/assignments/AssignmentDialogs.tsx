import { removeNameLabelReminder, type AssignmentResult, type Condition } from '@galgalook/shared';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useAssignChair, useReplaceChair, useReturnChair } from '../../api/assignments.ts';
import { ApiError } from '../../api/http.ts';
import { Modal } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass } from '../../components/ui.ts';
import {
  ConditionChoice,
  DialogAlert,
  NameLabelLink,
  NoteField,
  RemoveLabelReminder,
  StorageChoice,
} from './AssignmentFields.tsx';
import { useCanOfferNameLabel } from './useCanOfferNameLabel.ts';
import { ChairPicker, PatientPicker, type PickedChair, type PickedPatient } from './Pickers.tsx';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');

function Summary({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-navy-50 p-3 text-lg text-navy-950">{children}</p>;
}

/** The last screen of a flow: what to do with the name label now. */
function Done({ result, onClose, offerLabel }: { result: AssignmentResult; onClose: () => void; offerLabel: boolean }) {
  const canOffer = useCanOfferNameLabel();
  return (
    <div className="mt-3 space-y-4">
      {result.returned ? <RemoveLabelReminder text={removeNameLabelReminder(result.patientDisplayName, result.returned.assetCode)} /> : null}
      {offerLabel && canOffer && result.assetCode ? (
        <p className="text-navy-800">
          להדפיס מדבקת שם חדשה ל{result.patientDisplayName}, להדביק על הכיסא <span className="ltr-nums">{result.assetCode}</span>?
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={buttonClass(offerLabel && canOffer ? 'secondary' : 'primary')} onClick={onClose} data-autofocus>
          {offerLabel && canOffer ? 'לא עכשיו' : 'הבנתי'}
        </button>
        {offerLabel && canOffer ? <NameLabelLink patientId={result.patientId} /> : null}
      </div>
    </div>
  );
}

/**
 * "שיוך": one side is fixed (the chair from its page, or the patient from theirs);
 * the user picks the other, then confirms. Nothing is saved before "שיוך".
 */
export function AssignDialog({ chair, patient, onClose }: { chair?: PickedChair; patient?: PickedPatient; onClose: () => void }) {
  const assign = useAssignChair();
  const toast = useToast();
  const [pickedChair, setPickedChair] = useState<PickedChair | null>(chair ?? null);
  const [pickedPatient, setPickedPatient] = useState<PickedPatient | null>(patient ?? null);
  const [step, setStep] = useState<'pick' | 'confirm'>('pick');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AssignmentResult | null>(null);
  const canOffer = useCanOfferNameLabel();

  const title = result ? 'הכיסא שויך' : chair ? `שיוך ${chair.assetCode} למטופל/ת` : `שיוך כיסא ל${patient?.displayName ?? ''}`;
  const ready = pickedChair && pickedPatient;

  const submit = async () => {
    if (!pickedChair || !pickedPatient) return;
    setError(null);
    try {
      const done = await assign.mutateAsync({ wheelchairId: pickedChair.id, patientId: pickedPatient.id, note });
      toast.show(`הכיסא ${done.assetCode} שויך ל${done.patientDisplayName}`, 'success');
      // A new name label is offered on computers; otherwise the flow ends here.
      if (canOffer) setResult(done);
      else onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Modal open onClose={onClose} title={title}>
      {result ? (
        <Done result={result} onClose={onClose} offerLabel />
      ) : step === 'pick' ? (
        <div className="mt-3 space-y-4">
          {chair ? <PatientPicker selected={pickedPatient} onSelect={setPickedPatient} /> : <ChairPicker selected={pickedChair} onSelect={setPickedChair} />}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button type="button" className={buttonClass('primary')} disabled={!ready} onClick={() => setStep('confirm')}>
              המשך
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          <Summary>
            לשייך את <span className="ltr-nums font-bold">{pickedChair!.assetCode}</span> ({pickedChair!.modelName} ·{' '}
            <span className="ltr-nums">{pickedChair!.seatSizeLabel}</span>) ל<strong>{pickedPatient!.displayName}</strong> – מחלקת{' '}
            {pickedPatient!.departmentName}?
          </Summary>
          <NoteField label="הערה" value={note} onChange={setNote} hint="ההערה תישמר בהיסטוריה של הכיסא ושל המטופל/ת." />
          <DialogAlert message={error} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={() => setStep('pick')}>
              <ArrowRight aria-hidden="true" className="size-5" />
              חזרה
            </button>
            <button type="button" className={buttonClass('primary')} disabled={assign.isPending} onClick={() => void submit()} data-autofocus>
              {assign.isPending ? 'משייכים…' : 'שיוך'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Storage room + "הכיסא תקין" / "צריך תיקון" + note, with the field errors. */
function useReturnFields() {
  const [storageId, setStorageId] = useState<string | null>(null);
  const [condition, setCondition] = useState<Condition | null>(null);
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const fields = (
    <>
      <StorageChoice value={storageId} onChange={setStorageId} error={missing && !storageId ? 'יש לבחור מחסן' : null} />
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
  const toast = useToast();
  const { fields, values, showMissing } = useReturnFields();
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AssignmentResult | null>(null);

  const submit = async () => {
    if (!values) return showMissing();
    setError(null);
    try {
      const done = await returnChair.mutateAsync({ wheelchairId: chair.id, input: values });
      toast.show(`הכיסא ${chair.assetCode} הוחזר ל${done.returned?.storageName ?? 'מחסן'}`, 'success');
      setResult(done);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Modal open onClose={onClose} title={result ? 'הכיסא הוחזר למחסן' : `החזרת ${chair.assetCode} למחסן`}>
      {result ? (
        <Done result={result} onClose={onClose} offerLabel={false} />
      ) : (
        <div className="mt-3 space-y-4">
          <p className="text-navy-800">
            הכיסא משויך ל<strong>{patientDisplayName}</strong>. אחרי ההחזרה השיוך יסתיים והכיסא יהיה במחסן שתבחרו.
          </p>
          {fields}
          <DialogAlert message={error} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button type="button" className={buttonClass('primary')} disabled={returnChair.isPending} onClick={() => void submit()}>
              {returnChair.isPending ? 'מחזירים…' : 'החזרה'}
            </button>
          </div>
        </div>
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
  const toast = useToast();
  const { fields, values, showMissing } = useReturnFields();
  const [step, setStep] = useState<'pick' | 'old'>('pick');
  const [newChair, setNewChair] = useState<PickedChair | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AssignmentResult | null>(null);

  const submit = async () => {
    if (!newChair) return;
    if (!values) return showMissing();
    setError(null);
    try {
      const done = await replace.mutateAsync({ patientId: patient.id, input: { ...values, wheelchairId: newChair.id } });
      toast.show(`הכיסא של ${patient.displayName} הוחלף ל-${done.assetCode}`, 'success');
      setResult(done);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Modal open onClose={onClose} title={result ? 'הכיסא הוחלף' : `החלפת כיסא ל${patient.displayName}`}>
      {result ? (
        <Done result={result} onClose={onClose} offerLabel />
      ) : step === 'pick' ? (
        <div className="mt-3 space-y-4">
          <p className="text-navy-800">
            1. בחירת הכיסא החדש. הכיסא הנוכחי (<span className="ltr-nums">{oldChair.assetCode}</span>) יחזור למחסן בשלב הבא.
          </p>
          <ChairPicker selected={newChair} onSelect={setNewChair} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={onClose}>
              ביטול
            </button>
            <button type="button" className={buttonClass('primary')} disabled={!newChair} onClick={() => setStep('old')}>
              המשך
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          <Summary>
            {patient.displayName} יקבל/תקבל את <span className="ltr-nums font-bold">{newChair!.assetCode}</span> ({newChair!.modelName} ·{' '}
            <span className="ltr-nums">{newChair!.seatSizeLabel}</span>).
          </Summary>
          <p className="font-medium text-navy-900">
            2. הכיסא הקודם, <span className="ltr-nums">{oldChair.assetCode}</span>:
          </p>
          {fields}
          <DialogAlert message={error} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={() => setStep('pick')}>
              <ArrowRight aria-hidden="true" className="size-5" />
              חזרה
            </button>
            <button type="button" className={buttonClass('primary')} disabled={replace.isPending} onClick={() => void submit()}>
              {replace.isPending ? 'מחליפים…' : 'החלפה'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
