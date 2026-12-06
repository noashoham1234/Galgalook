import { CheckCircle2, Wrench } from 'lucide-react';
import { useCan } from '../../auth/useCan.ts';
import { ActionButton } from '../assignments/ChairAssignmentActions.tsx';
import { useBackFromRepair } from './useBackFromRepair.tsx';
import { useSendToRepair } from './useSendToRepair.ts';

/**
 * Maintenance (4R-d, 2026-12-02; one click since 2026-12-06): no repair management in the system –
 * the maintenance team has its own form. "שליחה לתיקון" is ONE click, no dialog and no note: the
 * chair is marked "בתיקון", the maintenance form (if its link is set in "הגדרות מוסד") opens in a new
 * tab and the chair code is copied for pasting into it; a message with "ביטול" stays 8 s.
 * "חזר מתיקון" marks it "תקין" again.
 */

/** The chair page's repair button (chairs.edit): "שליחה לתיקון" or "חזר מתיקון". */
export function ChairRepairActions({ chair }: { chair: { id: string; assetCode: string; condition: 'ready' | 'in_repair'; lifecycle: 'active' | 'retired' } }) {
  const allowed = useCan('chairs.edit');
  const send = useSendToRepair();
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
      <ActionButton icon={<Wrench aria-hidden="true" className="size-5" />} label="שליחה לתיקון" blocked={null} onClick={() => send(chair)} />
    </>
  );
}
