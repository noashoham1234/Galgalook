import { CheckCircle2, ExternalLink, Wrench } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../api/http.ts';
import { useInstitutionSettings } from '../../api/institution.ts';
import { useStartRepair } from '../../api/repairs.ts';
import { useCan } from '../../auth/useCan.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass } from '../../components/ui.ts';
import { focusFirstError } from '../../lib/focusError.ts';
import { DialogAlert, NoteField } from '../assignments/AssignmentFields.tsx';
import { ActionButton } from '../assignments/ChairAssignmentActions.tsx';
import { openMaintenanceForm } from './maintenanceForm.ts';
import { useBackFromRepair } from './useBackFromRepair.tsx';

/**
 * Maintenance (4R-d, 2026-12-02): no repair management in the system – the maintenance team
 * has its own form. "שליחה לתיקון" marks the chair "בתיקון" (an optional short note) and opens
 * that form in a new tab; "חזר מתיקון" marks it "תקין" again. No form link yet → only the mark.
 */

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');

/** "שליחה לתיקון": an optional note; the maintenance form opens on "שליחה" (if it is set). */
export function SendToRepairDialog({ chair, onClose }: { chair: { id: string; assetCode: string }; onClose: () => void }) {
  const start = useStartRepair();
  const settings = useInstitutionSettings();
  const canEditSettings = useCan('settings.edit');
  const toast = useToast();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const formUrl = settings.data?.maintenanceFormUrl ?? null;

  const submit = async () => {
    setError(null);
    // Opened right on the click (a browser blocks a new tab opened later, after waiting for the server).
    if (formUrl) openMaintenanceForm(formUrl);
    try {
      await start.mutateAsync({ wheelchairId: chair.id, note });
      toast.show(`הכיסא ${chair.assetCode} סומן "בתיקון"`, 'success');
      onClose();
    } catch (e) {
      setError(errorText(e));
      focusFirstError();
    }
  };

  return (
    <Modal open onClose={onClose} title={`שליחת ${chair.assetCode} לתיקון`}>
      <ModalBody className="space-y-4">
        <NoteField label="הערה קצרה (רשות)" value={note} onChange={setNote} />
        {formUrl ? (
          <p className="text-sm text-navy-700">טופס התחזוקה ייפתח בלשונית חדשה.</p>
        ) : (
          <p role="note" data-no-form-link className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950 ring-1 ring-amber-200">
            יש להגדיר קישור לטופס התחזוקה.{' '}
            {canEditSettings ? (
              <Link to="/admin/institution" className="font-medium underline underline-offset-2">
                להגדרות מוסד
              </Link>
            ) : null}
          </p>
        )}
        <DialogAlert message={error} />
      </ModalBody>
      <ModalFooter>
        <button type="button" className={buttonClass('secondary')} onClick={onClose}>
          ביטול
        </button>
        <button type="button" className={buttonClass('primary')} disabled={start.isPending} onClick={() => void submit()} data-autofocus>
          {formUrl ? <ExternalLink aria-hidden="true" className="size-5" /> : null}
          {start.isPending ? 'שומרים…' : 'שליחה לתיקון'}
        </button>
      </ModalFooter>
    </Modal>
  );
}

/** The chair page's repair button (chairs.edit): "שליחה לתיקון" or "חזר מתיקון". */
export function ChairRepairActions({ chair }: { chair: { id: string; assetCode: string; condition: 'ready' | 'in_repair'; lifecycle: 'active' | 'retired' } }) {
  const allowed = useCan('chairs.edit');
  const [open, setOpen] = useState(false);
  const back = useBackFromRepair();
  if (!allowed || chair.lifecycle === 'retired') return null;
  if (chair.condition === 'in_repair' || back.dialog) {
    return (
      <>
        {chair.condition === 'in_repair' ? (
          <ActionButton icon={<CheckCircle2 aria-hidden="true" className="size-5" />} label="חזר מתיקון" blocked={null} onClick={() => void back.run(chair)} />
        ) : null}
        {back.dialog}
      </>
    );
  }
  return (
    <>
      <ActionButton icon={<Wrench aria-hidden="true" className="size-5" />} label="שליחה לתיקון" blocked={null} onClick={() => setOpen(true)} />
      {open ? <SendToRepairDialog chair={chair} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
