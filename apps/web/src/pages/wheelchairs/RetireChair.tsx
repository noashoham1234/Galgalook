import { RETIRE_ASSIGNED_MESSAGE, type Wheelchair } from '@galgalook/shared';
import { Archive } from 'lucide-react';
import { useId, useState } from 'react';
import { ApiError } from '../../api/http.ts';
import { useRetireWheelchair } from '../../api/hooks.ts';
import { useCan } from '../../auth/useCan.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, inputClass } from '../../components/ui.ts';
import { formatDate } from '../../lib/format.ts';
import { focusFirstError } from '../../lib/focusError.ts';
import { BlockedHint } from '../assignments/ChairAssignmentActions.tsx';

/**
 * "הוצאה משימוש" – physio manager only, for a chair that is not assigned.
 * Not shown at all to other roles; for an assigned chair it is greyed out with the reason. Never deletes the chair.
 */
export function RetireChairButton({ chair, assigned }: { chair: Wheelchair; assigned: boolean }) {
  const allowed = useCan('chairs.retire');
  const [open, setOpen] = useState(false);
  if (!allowed || chair.lifecycle === 'retired') return null;
  const blocked = assigned ? RETIRE_ASSIGNED_MESSAGE : null;

  return (
    <>
      <button type="button" className={buttonClass('secondary')} disabled={Boolean(blocked)} onClick={() => setOpen(true)}>
        <Archive aria-hidden="true" className="size-5" />
        הוצאה משימוש
        {blocked ? <span className="sr-only"> – {blocked}</span> : null}
      </button>
      {blocked ? <BlockedHint text={blocked} /> : null}
      {open ? <RetireDialog chair={chair} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function RetireDialog({ chair, onClose }: { chair: Wheelchair; onClose: () => void }) {
  const retire = useRetireWheelchair(chair.id);
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();

  const submit = async () => {
    if (reason.trim().length < 2) {
      setError('יש לכתוב את סיבת ההוצאה משימוש');
      return focusFirstError();
    }
    try {
      await retire.mutateAsync(reason.trim());
      toast.show(`הכיסא ${chair.assetCode} הוצא משימוש`, 'success');
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');
      focusFirstError();
    }
  };

  return (
    <Modal open onClose={onClose} title={`הוצאה משימוש של ${chair.assetCode}`} role="alertdialog">
      <ModalBody className="space-y-4 pt-1">
        <p className="text-navy-800">
          הכיסא לא יימחק: ההיסטוריה שלו נשמרת, אבל לא יהיה אפשר לשייך אותו יותר. הפעולה מיועדת לכיסא שאינו ראוי לשימוש.
        </p>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={fieldId} className="font-medium text-navy-900">
            סיבה <span className="text-red-700" aria-hidden="true">*</span>
          </label>
          <textarea
            id={fieldId}
            rows={3}
            className={`${inputClass} py-2`}
            value={reason}
            aria-invalid={Boolean(error)}
            aria-describedby={[`${fieldId}-hint`, error ? `${fieldId}-error` : null].filter(Boolean).join(' ')}
            onChange={(e) => setReason(e.target.value)}
            data-autofocus
          />
          {/* The reason is printed in the "הוצאו משימוש" report (6a) – never a patient's name (user, 2026-12-08). */}
          <p id={`${fieldId}-hint`} className="text-sm text-navy-600" data-retire-hint>
            בלי שמות מטופלים או פרטים מזהים.
          </p>
          {error ? (
            <p id={`${fieldId}-error`} className="text-sm font-medium text-red-700">
              {error}
            </p>
          ) : null}
        </div>
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            ביטול
          </button>
          <button type="button" className={buttonClass('danger')} disabled={retire.isPending} onClick={() => void submit()}>
            {retire.isPending ? 'מוציאים משימוש…' : 'הוצאה משימוש'}
          </button>
        </ModalFooter>
    </Modal>
  );
}

/** Shown on the chair page of a retired chair. */
export function RetiredNotice({ chair }: { chair: Wheelchair }) {
  if (chair.lifecycle !== 'retired') return null;
  return (
    <p role="note" className="mb-6 rounded-lg border border-slate-300 bg-slate-50 p-3 text-slate-800">
      <strong>הכיסא הוצא משימוש</strong>
      {chair.retiredAt ? (
        <>
          {' '}
          בתאריך <span className="ltr-nums">{formatDate(chair.retiredAt)}</span>
        </>
      ) : null}
      {chair.retirementReason ? <> · סיבה: {chair.retirementReason}</> : null}
    </p>
  );
}
