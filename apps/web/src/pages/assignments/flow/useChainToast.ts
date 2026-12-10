import { chainLabelLines, transferText, type ChainResult } from '@galgalook/shared';
import { useNavigate } from 'react-router';
import { useInstitutionSettings } from '../../../api/institution.ts';
import { useToast } from '../../../components/toast-context.ts';
import { openMaintenanceForm } from '../../repairs/maintenanceForm.ts';
import { useCanOfferNameLabel } from '../useCanOfferNameLabel.ts';

/** How long the message with the name-label lines stays. */
const CHAIN_TOAST_MS = 10000;

/** The message after saving: what moved, and what to do with the name labels (labels belong to the patients). */
export function useChainToast() {
  const toast = useToast();
  const navigate = useNavigate();
  const canPrint = useCanOfferNameLabel();
  const formUrl = useInstitutionSettings().data?.maintenanceFormUrl ?? null;
  return (r: ChainResult) => {
    const first = r.steps[0]!;
    // Each move as "[הקודם/ת ←] WC-3 – ריקליינר 45X40 ← [המקבל/ת]" (2026-12-07).
    const move = (s: ChainResult['steps'][number]) => transferText(s, s.fromPatient?.displayName ?? null, s.patientDisplayName);
    const message =
      r.steps.length > 1
        ? [`בוצעו ${r.steps.length} העברות:`, ...r.steps.map(move)].join('\n')
        : first.fromPatient
          ? `הכיסא עבר: ${move(first)}`
          : first.previousAssetCode
            ? `הכיסא הוחלף: ${move(first)}`
            : `הכיסא שויך: ${move(first)}`;
    const lines = chainLabelLines(r);
    if (r.waiting) lines.push(`${r.waiting.displayName} נשאר/ה בלי כיסא (מחכה לכיסא).`);
    const firstLabel = r.steps.find((s) => s.firstChair);
    // The old chair went to storage needing repair: the maintenance form first (4R-d).
    const repairForm = r.returned?.condition === 'in_repair' && formUrl ? formUrl : null;
    toast.show(message, 'success', {
      details: lines.join('\n'),
      action: repairForm
        ? { label: 'פתיחת טופס התחזוקה', onClick: () => openMaintenanceForm(repairForm), variant: 'button', icon: 'open' }
        : !canPrint
        ? undefined
        : firstLabel
          ? { label: 'הדפסת מדבקת שם', onClick: () => navigate(`/labels?patients=${firstLabel.patientId}`), variant: 'button', icon: 'print' }
          : { label: 'המדבקה אבדה? הדפסת מדבקה חדשה', onClick: () => navigate(`/labels?patients=${first.patientId}`), variant: 'link', icon: 'print' },
      durationMs: CHAIN_TOAST_MS,
    });
  };
}
