import { ApiError } from '../../api/http.ts';
import { useFinishRepair } from '../../api/repairs.ts';
import { useToast } from '../../components/toast-context.ts';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');

/** "חזר מתיקון": the chair is "תקין" again (no questions). */
export function useBackFromRepair() {
  const finish = useFinishRepair();
  const toast = useToast();
  return {
    pending: finish.isPending,
    run: async (chair: { id: string; assetCode: string }) => {
      try {
        await finish.mutateAsync({ wheelchairId: chair.id });
        toast.show(`הכיסא ${chair.assetCode} חזר מתיקון ומסומן "תקין"`, 'success');
      } catch (e) {
        toast.show(errorText(e), 'error');
      }
    },
  };
}
