import { useState, type ReactNode } from 'react';
import type { CloseRepairResult } from '@galgalook/shared';
import { ApiError } from '../../api/http.ts';
import { useFinishRepair } from '../../api/repairs.ts';
import { useToast } from '../../components/toast-context.ts';
import { ReturnDialog } from '../assignments/AssignmentDialogs.tsx';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');

/**
 * "חזר מתיקון": the chair is "תקין" again (no questions). A private chair whose owner got a
 * temporary chair meanwhile: a dialog offers to return that one to storage at once (after the
 * 4R review); when it is not returned now, the physio managers keep a bell reminder.
 * Render `dialog` next to the button.
 */
export function useBackFromRepair(): { pending: boolean; run: (chair: { id: string; assetCode: string }) => Promise<void>; dialog: ReactNode } {
  const finish = useFinishRepair();
  const toast = useToast();
  const [temporary, setTemporary] = useState<CloseRepairResult['temporaryChair']>(null);
  return {
    pending: finish.isPending,
    run: async (chair) => {
      try {
        const result = await finish.mutateAsync({ wheelchairId: chair.id });
        toast.show(`הכיסא ${chair.assetCode} חזר מתיקון ומסומן "תקין"`, 'success');
        if (result.temporaryChair) setTemporary(result.temporaryChair);
      } catch (e) {
        toast.show(errorText(e), 'error');
      }
    },
    dialog: temporary ? (
      <ReturnDialog
        chair={temporary}
        patientDisplayName={temporary.patientDisplayName}
        intro={`הכיסא הפרטי של ${temporary.patientDisplayName} חזר אליו/ה. להחזיר למחסן את הכיסא הזמני ${temporary.assetCode}?`}
        onClose={() => setTemporary(null)}
      />
    ) : null,
  };
}
