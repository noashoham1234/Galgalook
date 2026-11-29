import { daysOpen, type OpenRepairItem } from '@galgalook/shared';
import { CheckCircle2, ImageIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useOpenRepairs } from '../../api/repairs.ts';
import { useCan } from '../../auth/useCan.ts';
import { PageHeader } from '../../components/PageHeader.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { buttonClass, cardClass } from '../../components/ui.ts';
import { formatDate } from '../../lib/format.ts';
import { RepairDialog } from './RepairParts.tsx';

const daysText = (n: number) => (n === 0 ? 'נפתח היום' : n === 1 ? 'פתוח יום אחד' : `פתוח ${n} ימים`);

/**
 * "תחזוקה" (Phase 4b, also on phones): every chair in repair now, the oldest
 * first – where it is, its patient (repair does not end an assignment), since
 * when, who opened it and what is wrong; "סיום תיקון" for chairs.edit.
 */
export function MaintenancePage() {
  const repairs = useOpenRepairs();
  const canEdit = useCan('chairs.edit');
  const [closing, setClosing] = useState<OpenRepairItem | null>(null);

  return (
    <>
      <PageHeader title="תחזוקה" description="הכיסאות שבתיקון עכשיו, מהוותיק לחדש. כיסא משויך נשאר אצל המטופל/ת גם בזמן התיקון." />
      <section className={cardClass} aria-label="כיסאות בתיקון">
        {repairs.isPending ? (
          <LoadingState label="טוען תיקונים…" />
        ) : repairs.isError ? (
          <ErrorState onRetry={() => void repairs.refetch()} />
        ) : repairs.data.length === 0 ? (
          <EmptyState title="אין כיסאות בתיקון" description="כל הכיסאות תקינים כרגע." />
        ) : (
          <ul className="divide-y divide-navy-100">
            {repairs.data.map((r) => (
              <li key={r.repairId} data-repair-row={r.assetCode} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-lg font-semibold text-navy-950">
                    <Link to={`/wheelchairs/${r.wheelchairId}`} className="hover:text-teal-700 hover:underline">
                      <span className="ltr-nums">{r.assetCode}</span>
                    </Link>
                  </p>
                  <p className="font-medium text-navy-900">
                    <span className="whitespace-nowrap">{r.modelName}</span> · <span className="ltr-nums">{r.seatSizeLabel}</span>
                  </p>
                  <p className="text-navy-700">
                    {r.locationName ?? 'ללא מיקום'}
                    {r.patientDisplayName ? <> · משויך ל{r.patientDisplayName}</> : null}
                  </p>
                  <p className="text-sm text-navy-700">
                    <strong className="text-amber-800">{daysText(daysOpen(r.openedAt))}</strong> · מאז{' '}
                    <span className="ltr-nums">{formatDate(r.openedAt)}</span> · נפתח על ידי {r.openedBy}
                    {r.photoCount ? (
                      <span className="ms-2 inline-flex items-center gap-1">
                        <ImageIcon aria-hidden="true" className="size-4" />
                        {r.photoCount === 1 ? 'תמונה אחת' : `${r.photoCount} תמונות`}
                      </span>
                    ) : null}
                  </p>
                  {r.faultNote ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-950">התקלה: {r.faultNote}</p> : null}
                </div>
                {canEdit ? (
                  <button type="button" className={buttonClass('secondary', 'w-full sm:w-auto')} onClick={() => setClosing(r)}>
                    <CheckCircle2 aria-hidden="true" className="size-5" />
                    סיום תיקון
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {closing ? <RepairDialog kind="close" chair={{ id: closing.wheelchairId, assetCode: closing.assetCode }} onClose={() => setClosing(null)} /> : null}
    </>
  );
}
