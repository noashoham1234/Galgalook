import { chainLabelLines, type ChainResult, type Condition } from '@galgalook/shared';
import { AlertTriangle, ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useChainChairs } from '../../api/assignments.ts';
import { useInstitutionSettings } from '../../api/institution.ts';
import { openMaintenanceForm } from '../repairs/maintenanceForm.ts';
import { usePatientActiveRequest } from '../../api/chairRequests.ts';
import { ApiError } from '../../api/http.ts';
import { useCan } from '../../auth/useCan.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass } from '../../components/ui.ts';
import { focusFirstError } from '../../lib/focusError.ts';
import { RequestDialog } from '../requests/RequestParts.tsx';
import { ConditionChoice, DialogAlert, NoteField, StorageChoice } from './AssignmentFields.tsx';
import { RequestQuestion } from './RequestQuestion.tsx';
import { ChairPicker, type PickedChair, type PickedPatient } from './Pickers.tsx';
import { useCanOfferNameLabel } from './useCanOfferNameLabel.ts';

interface ChainLink {
  patient: PickedPatient;
  chair: PickedChair;
}

/** How long the message with the name-label lines stays. */
const CHAIN_TOAST_MS = 10000;

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');

/** "מטופל/ת ← כיסא ← מטופל/ת": the chain so far, one line per chair. */
export function ChainView({ links, waiting }: { links: ChainLink[]; waiting: PickedChair['holder'] | null }) {
  if (links.length === 0) return null;
  return (
    <ol aria-label="השרשרת" data-chain className="space-y-1 rounded-lg bg-navy-50 p-3 text-navy-950">
      {links.map((l) => (
        <li key={l.chair.id} className="flex flex-wrap items-center gap-x-2">
          <strong>{l.patient.displayName}</strong>
          <ArrowLeft aria-label="מקבל/ת את" className="size-4 text-navy-500" />
          <span className="ltr-nums font-semibold">{l.chair.assetCode}</span>
          {l.chair.holder ? (
            <>
              <ArrowLeft aria-label="מ" className="size-4 text-navy-500" />
              <span>{l.chair.holder.displayName}</span>
            </>
          ) : (
            <span className="text-sm text-navy-600">({l.chair.locationName ?? 'מחסן'})</span>
          )}
        </li>
      ))}
      {waiting ? (
        <li className="font-medium text-amber-900" data-chain-waiting>
          {waiting.displayName} – ללא כיסא
        </li>
      ) : null}
    </ol>
  );
}

/** The message after saving: what moved, and what to do with the name labels (labels belong to the patients). */
function useChainToast() {
  const toast = useToast();
  const navigate = useNavigate();
  const canPrint = useCanOfferNameLabel();
  const formUrl = useInstitutionSettings().data?.maintenanceFormUrl ?? null;
  return (r: ChainResult) => {
    const first = r.steps[0]!;
    const message =
      r.steps.length > 1
        ? `בוצעו ${r.steps.length} העברות: ${r.steps.map((s) => `${s.assetCode} ל${s.patientDisplayName}`).join(', ')}`
        : first.fromPatient
          ? `הכיסא ${first.assetCode} עבר מ${first.fromPatient.displayName} ל${first.patientDisplayName}`
          : first.previousAssetCode
          ? `הכיסא של ${first.patientDisplayName} הוחלף ל-${first.assetCode}`
          : `הכיסא ${first.assetCode} שויך ל${first.patientDisplayName}`;
    const lines = chainLabelLines(r);
    if (r.waiting) lines.push(`${r.waiting.displayName} נשאר/ה בלי כיסא (ממתין/ה לכיסא).`);
    const firstLabel = r.steps.find((s) => s.firstChair);
    // The old chair went to storage needing repair: the maintenance form first (4R-d).
    const repairForm = r.returned?.condition === 'in_repair' && formUrl ? formUrl : null;
    toast.show(message, 'success', {
      details: lines.join('\n'),
      action: repairForm
        ? { label: 'פתיחת טופס התחזוקה', onClick: () => openMaintenanceForm(repairForm), variant: 'button' }
        : !canPrint
        ? undefined
        : firstLabel
          ? { label: 'הדפסת מדבקת שם', onClick: () => navigate(`/labels?patients=${firstLabel.patientId}`), variant: 'button' }
          : { label: 'המדבקה אבדה? הדפסת מדבקה חדשה', onClick: () => navigate(`/labels?patients=${first.patientId}`), variant: 'link' },
      durationMs: CHAIN_TOAST_MS,
    });
  };
}

/**
 * "שיוך כיסא" / "החלפת כיסא" with the transfer chain (2026-12-02). The user picks a chair for
 * `patient` – available or assigned to someone else. An assigned chair means the person who had
 * it needs a chair now: the dialog offers to pick one for them (available, again someone else's,
 * or the first patient's old chair), and so on; or to stop there – that person is left without a
 * chair ("ממתין/ה לכיסא"). The chain is shown at every step. Nothing is saved before "אישור",
 * then everything is saved together.
 */
export function ChainDialog({
  patient,
  initialChair,
  onClose,
}: {
  /** The patient the user works for; `currentChair` = their chair now (a replacement). */
  patient: PickedPatient;
  /** A chair chosen already (dropped on the patient, or from the bell). */
  initialChair?: PickedChair;
  onClose: () => void;
}) {
  const oldChair = patient.currentChair ?? null;
  const isOldChair = (c: PickedChair) => oldChair !== null && c.id === oldChair.id;
  /** The step after a chair was chosen: someone else's chair (not the first patient's old one) → ask about them. */
  const stepAfter = (c: PickedChair): 'next' | 'confirm' => (c.holder && !isOldChair(c) ? 'next' : 'confirm');

  const [links, setLinks] = useState<ChainLink[]>(initialChair ? [{ patient, chair: initialChair }] : []);
  const [current, setCurrent] = useState<PickedPatient>(patient);
  const [step, setStep] = useState<'pick' | 'next' | 'confirm'>(initialChair ? stepAfter(initialChair) : 'pick');
  const [picked, setPicked] = useState<PickedChair | null>(null);
  const [pickTried, setPickTried] = useState(false);
  const [storageId, setStorageId] = useState<string | null>(null);
  const [condition, setCondition] = useState<Condition | null>(null);
  const [missing, setMissing] = useState(false);
  const [note, setNote] = useState('');
  const [receive, setReceive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState<{ modelId: string; seatSizeId: string } | null>(null);
  const chainSave = useChainChairs();
  const doneToast = useChainToast();
  const activeRequest = usePatientActiveRequest(patient.id);
  const canRequest = useCan('requests.create');

  const lastChair = links.at(-1)?.chair ?? null;
  const holderLeft = lastChair && stepAfter(lastChair) === 'next' ? lastChair.holder! : null;
  const oldChairUsed = oldChair !== null && links.some((l) => isOldChair(l.chair));
  const needsOldChairFields = oldChair !== null && !oldChairUsed;
  const forFirst = current.id === patient.id;

  if (requesting) {
    return <RequestDialog patient={patient} initialModelId={requesting.modelId} initialSeatSizeId={requesting.seatSizeId} onClose={onClose} />;
  }

  const choose = () => {
    if (!picked) {
      setPickTried(true);
      focusFirstError();
      return;
    }
    setLinks((l) => [...l, { patient: current, chair: picked }]);
    setStep(stepAfter(picked));
    setPicked(null);
    setPickTried(false);
  };

  const back = () => {
    // Undo the last link and pick again for that patient.
    const last = links.at(-1);
    if (!last) return onClose();
    setLinks((l) => l.slice(0, -1));
    setCurrent(last.patient);
    setPicked(last.chair);
    setStep('pick');
  };

  const continueWith = (holder: NonNullable<PickedChair['holder']>) => {
    setCurrent({ id: holder.id, displayName: holder.displayName, departmentName: holder.departmentName, currentChair: null });
    setStep('pick');
  };

  const submit = async () => {
    if (needsOldChairFields && (!storageId || !condition)) {
      setMissing(true);
      focusFirstError();
      return;
    }
    setError(null);
    try {
      const done = await chainSave.mutateAsync({
        links: links.map((l) => ({ patientId: l.patient.id, wheelchairId: l.chair.id })),
        oldChair: needsOldChairFields ? { storageLocationId: storageId!, condition: condition! } : null,
        note,
        receiveRequestId: activeRequest.data && receive ? activeRequest.data.id : null,
      });
      doneToast(done);
      onClose();
    } catch (e) {
      setError(errorText(e));
      focusFirstError();
    }
  };

  const title = oldChair ? `החלפת כיסא ל${patient.displayName}` : `שיוך כיסא ל${patient.displayName}`;
  const footer = (main: ReactNode) => (
    <ModalFooter>
      {links.length > (initialChair ? 1 : 0) ? (
        <button type="button" className={buttonClass('secondary')} onClick={back}>
          <ArrowRight aria-hidden="true" className="size-5" />
          חזרה
        </button>
      ) : (
        <button type="button" className={buttonClass('secondary')} onClick={onClose}>
          ביטול
        </button>
      )}
      {main}
    </ModalFooter>
  );

  return (
    <Modal open onClose={onClose} title={title} size="lg">
      {step === 'pick' ? (
        <>
          <ModalBody className="space-y-3">
            <ChainView links={links} waiting={null} />
            <p className="font-medium text-navy-900">בחירת כיסא ל{current.displayName}:</p>
            <ChairPicker
              selected={picked}
              onSelect={setPicked}
              allowAssigned
              excludeIds={[...links.map((l) => l.chair.id), ...(forFirst && oldChair ? [oldChair.id] : [])]}
              excludeHolderIds={links.map((l) => l.patient.id).concat(current.id)}
              offered={
                !forFirst && oldChair && !oldChairUsed
                  ? {
                      chair: { ...oldChair, modelName: oldChair.modelName ?? '', seatSizeLabel: oldChair.seatSizeLabel ?? '', holder: null, locationName: null },
                      label: `הכיסא הקודם של ${patient.displayName}`,
                    }
                  : undefined
              }
              request={forFirst ? (activeRequest.data ?? null) : null}
              error={pickTried && !picked ? 'יש לבחור כיסא' : null}
              onRequestChair={forFirst && canRequest && activeRequest.isSuccess && !activeRequest.data ? setRequesting : undefined}
            />
          </ModalBody>
          {footer(
            <button type="button" className={buttonClass('primary')} onClick={choose}>
              המשך
            </button>,
          )}
        </>
      ) : step === 'next' && holderLeft ? (
        <>
          <ModalBody className="space-y-4">
            <ChainView links={links} waiting={null} />
            <p role="status" className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <span>
                הכיסא <span className="ltr-nums">{lastChair!.assetCode}</span> היה של <strong>{holderLeft.displayName}</strong>. לתת ל{holderLeft.displayName} כיסא אחר?
              </span>
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              {holderLeft.active ? (
                <button type="button" className={buttonClass('primary')} onClick={() => continueWith(holderLeft)} data-autofocus>
                  <Check aria-hidden="true" className="size-5" />
                  בחירת כיסא ל{holderLeft.displayName}
                </button>
              ) : null}
              <button type="button" className={buttonClass('secondary')} onClick={() => setStep('confirm')}>
                {holderLeft.active ? `לעצור כאן – ${holderLeft.displayName} יישאר/תישאר בלי כיסא` : 'המשך'}
              </button>
            </div>
          </ModalBody>
          {footer(null)}
        </>
      ) : (
        <>
          <ModalBody className="space-y-4">
            <ChainView links={links} waiting={holderLeft?.active ? holderLeft : null} />
            {holderLeft?.active ? (
              <p role="note" className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950" data-waiting-warning>
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                <span>
                  <strong>{holderLeft.displayName}</strong> נשאר/ה בלי כיסא, ויסומן/תסומן "ממתין/ה לכיסא".
                </span>
              </p>
            ) : null}
            {activeRequest.data && links[0] ? (
              <RequestQuestion request={activeRequest.data} chair={links[0].chair} receive={receive} onReceive={setReceive} />
            ) : null}
            {needsOldChairFields ? (
              <>
                <p className="font-medium text-navy-900">
                  הכיסא הקודם של {patient.displayName}, <span className="ltr-nums">{oldChair!.assetCode}</span>:
                </p>
                <StorageChoice value={storageId} onChange={setStorageId} error={missing && !storageId ? 'יש לבחור מחסן' : null} legend="לאיזה מחסן הוא חוזר?" />
                <ConditionChoice value={condition} onChange={setCondition} error={missing && !condition ? 'יש לבחור אם הכיסא תקין או צריך תיקון' : null} />
              </>
            ) : null}
            <NoteField label={condition === 'in_repair' && needsOldChairFields ? 'הערה (מה צריך לתקן?)' : 'הערה'} value={note} onChange={setNote} />
            <DialogAlert message={error} />
          </ModalBody>
          {footer(
            <button type="button" className={buttonClass('primary')} disabled={chainSave.isPending} onClick={() => void submit()} data-autofocus>
              {chainSave.isPending ? 'שומרים…' : 'אישור'}
            </button>,
          )}
        </>
      )}
    </Modal>
  );
}
