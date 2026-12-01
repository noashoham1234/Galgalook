import { groupRequestsByModelAndSize, isUrgent } from '@galgalook/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useChairRequests } from '../../api/chairRequests.ts';
import { useCan } from '../../auth/useCan.ts';
import { PageHeader } from '../../components/PageHeader.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { buttonClass, cardClass } from '../../components/ui.ts';
import { MyDepartmentsToggle } from '../../components/MyDepartmentsToggle.tsx';
import { useMyDepartments } from '../../lib/myDepartments.ts';
import { RequestDialog, RequestRow } from './RequestParts.tsx';

/**
 * "בקשות לכיסאות" – the waiting list (Phase 4d), also on phones. Grouped by
 * model + size; inside a group the most urgent (1–10) first, then the oldest (server order). A
 * physiotherapist sees only their own requests; the physio manager and
 * management see all (management without actions).
 */
export function RequestsPage() {
  const canCreate = useCan('requests.create');
  const manager = useCan('requests.manage');
  const [showDone, setShowDone] = useState(false);
  const [creating, setCreating] = useState(false);
  const departments = useMyDepartments('requests');
  const requests = useChairRequests({ status: showDone ? 'all' : 'active', departmentIds: departments.departmentIds ? [...departments.departmentIds] : undefined });
  const groups = groupRequestsByModelAndSize(requests.data ?? []);
  const seesAll = !canCreate || manager;

  return (
    <>
      <PageHeader
        title="בקשות לכיסאות"
        description={seesAll ? 'לפי דגם ומידה. בכל קבוצה – הדחופות קודם, ואחריהן הוותיקות.' : 'הבקשות שלך, לפי דגם ומידה.'}
        actions={
          canCreate ? (
            <button type="button" className={buttonClass('primary')} onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" className="size-5" />
              בקשה חדשה
            </button>
          ) : null
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <MyDepartmentsToggle state={departments} />
        <label className="flex min-h-11 cursor-pointer items-center gap-2 font-medium text-navy-900">
          <input type="checkbox" className="size-5 accent-teal-700" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
          הצגת בקשות שהתקבלו או בוטלו
        </label>
      </div>
      {requests.isPending ? (
        <LoadingState label="טוען בקשות…" />
      ) : requests.isError ? (
        <ErrorState onRetry={() => void requests.refetch()} />
      ) : groups.length === 0 ? (
        <section className={cardClass}>
          <EmptyState title="אין בקשות פתוחות" description={canCreate ? 'בקשה חדשה נוצרת בכפתור "בקשה חדשה" או מדף המטופל/ת.' : undefined} />
        </section>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => {
            const first = group[0]!;
            const urgent = group.filter((r) => isUrgent(r.urgency) && (r.status === 'open' || r.status === 'ordered')).length;
            return (
              <section key={`${first.modelId}|${first.seatSizeId}`} className={cardClass} aria-label={`${first.modelName} ${first.seatSizeLabel}`}>
                <h2 className="flex flex-wrap items-center gap-2 border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
                  {first.modelName} · <span className="ltr-nums">{first.seatSizeLabel}</span>
                  <span className="text-base font-normal text-navy-600">
                    ({group.length === 1 ? 'בקשה אחת' : `${group.length} בקשות`}
                    {urgent ? `, ${urgent === 1 ? 'אחת דחופה' : `${urgent} דחופות`}` : ''})
                  </span>
                </h2>
                <ul className="divide-y divide-navy-100">
                  {group.map((r) => (
                    <RequestRow key={r.id} request={r} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {creating ? <RequestDialog onClose={() => setCreating(false)} /> : null}
    </>
  );
}
