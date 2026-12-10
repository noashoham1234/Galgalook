import { ApiError } from '../../api/http.ts';
import { useInstitutionSettings } from '../../api/institution.ts';
import { useStartRepair, useUndoRepair } from '../../api/repairs.ts';
import { useCan } from '../../auth/useCan.ts';
import { useToast } from '../../components/toast-context.ts';
import { openMaintenanceForm } from './maintenanceForm.ts';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');

/** How long the "סומן 'בתיקון'" message (with "ביטול") stays. */
const SEND_TO_REPAIR_TOAST_MS = 8000;

/** Copies the code; false when the browser does not allow it (e.g. a phone on a plain http address). */
function copyCode(code: string): Promise<boolean> {
  try {
    return navigator.clipboard.writeText(code).then(
      () => true,
      () => false,
    );
  } catch {
    return Promise.resolve(false);
  }
}

/**
 * "שליחה לתיקון" in one click. The form tab and the copy happen right in the click (a browser blocks
 * a new tab, and may refuse the clipboard, once we waited for the server); then the chair is marked.
 */
export function useSendToRepair() {
  const start = useStartRepair();
  const undo = useUndoRepair();
  const settings = useInstitutionSettings();
  const canEditSettings = useCan('settings.edit');
  const toast = useToast();
  return (chair: { id: string; assetCode: string }) => {
    const formUrl = settings.data?.maintenanceFormUrl ?? null;
    if (formUrl) openMaintenanceForm(formUrl);
    const copied = formUrl ? copyCode(chair.assetCode) : Promise.resolve(false);
    void (async () => {
      try {
        const { repairId } = await start.mutateAsync({ wheelchairId: chair.id, note: null });
        const message = formUrl
          ? (await copied)
            ? `${chair.assetCode} סומן "בתיקון". טופס התחזוקה נפתח והקוד הועתק.`
            : `${chair.assetCode} סומן "בתיקון". טופס התחזוקה נפתח. כדאי להעתיק את הקוד לטופס.`
          : `${chair.assetCode} סומן "בתיקון".`;
        toast.show(message, 'success', {
          details: !formUrl && canEditSettings ? 'אין קישור לטופס התחזוקה – אפשר להוסיף אותו ב"הגדרות מוסד".' : undefined,
          durationMs: SEND_TO_REPAIR_TOAST_MS,
          action: {
            label: 'ביטול',
            variant: 'secondary',
            icon: 'undo',
            onClick: () => {
              undo.mutate(
                { wheelchairId: chair.id, repairId },
                {
                  onSuccess: () => toast.show(`השליחה לתיקון בוטלה – ${chair.assetCode} תקין`, 'success'),
                  onError: (e) => toast.show(errorText(e), 'error'),
                },
              );
            },
          },
        });
      } catch (e) {
        toast.show(errorText(e), 'error');
      }
    })();
  };
}
