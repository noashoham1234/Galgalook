import { stocktakeTitle, type StocktakeListItem, type StocktakeSummary } from '@galgalook/shared';
import { ClipboardCheck, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { useOpenStocktake, useStocktakes } from '../../api/stocktakes.ts';
import { useCan } from '../../auth/useCan.ts';
import { Field } from '../../components/Field.tsx';
import { Modal, ModalBody, ModalFooter, modalFormClass } from '../../components/Modal.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { focusFirstError } from '../../lib/focusError.ts';
import { formatDate } from '../../lib/format.ts';

const ALL = 'all';

/** "נמצאו 10 · במקום אחר 1 · לא נסרקו 2 · לא מוכר 0" (each part on its own, never broken in the middle). */
export function SummaryLine({ summary }: { summary: StocktakeSummary }) {
  const parts = [
    `נמצאו במקום ${summary.here}`,
    `במקום אחר ${summary.elsewhere}`,
    `לא נסרקו ${summary.notCounted}`,
    `ברקוד לא מוכר ${summary.unknown}`,
  ];
  return (
    <p className="flex flex-wrap gap-x-3 text-sm text-navy-700" data-stocktake-summary-line>
      {parts.map((p) => (
        <span key={p} className="ltr-nums whitespace-nowrap">
          {p}
        </span>
      ))}
    </p>
  );
}

/** "ספירה חדשה" (stocktake.manage): one department, one storage room or the whole institution. */
function OpenStocktakeDialog({ onClose }: { onClose: () => void }) {
  const catalogs = useCatalogs();
  const open = useOpenStocktake();
  const navigate = useNavigate();
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const places = (catalogs.data?.locations ?? []).filter((l) => l.active);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!place) {
      setError('יש לבחור מקום');
      return focusFirstError();
    }
    try {
      const created = await open.mutateAsync({ locationId: place === ALL ? null : place, note });
      onClose();
      navigate(`/stocktake/${created.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'הפתיחה נכשלה. נסו שוב.');
      focusFirstError();
    }
  };

  return (
    <Modal open onClose={onClose} title="ספירה חדשה">
      <form onSubmit={(e) => void submit(e)} noValidate className={modalFormClass}>
        <ModalBody className="space-y-4 pt-2">
          <Field label="מה סופרים?" required error={error ?? undefined} hint="רשימת הכיסאות שאמורים להיות שם נקבעת עכשיו.">
            {(p) => (
              <select
                {...p}
                value={place}
                onChange={(e) => {
                  setPlace(e.target.value);
                  setError(null);
                }}
                className={inputClass}
                data-autofocus
              >
                <option value="">בחירה</option>
                <option value={ALL}>כל המוסד</option>
                <optgroup label="מחלקות">
                  {places
                    .filter((l) => l.type === 'department')
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="מחסנים">
                  {places
                    .filter((l) => l.type === 'storage')
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </optgroup>
              </select>
            )}
          </Field>
          <Field label="הערה (רשות)">
            {(p) => <input {...p} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} autoComplete="off" />}
          </Field>
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary')} disabled={open.isPending}>
            פתיחת הספירה
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

function Row({ s }: { s: StocktakeListItem }) {
  return (
    <li data-stocktake-row={s.stocktakeNumber} className="relative space-y-1 px-4 py-3 hover:bg-navy-50">
      <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-950">
        <Link to={`/stocktake/${s.id}`} className="after:absolute after:inset-0 hover:text-teal-700 hover:underline">
          {stocktakeTitle(s)}
        </Link>
        <span
          className={`rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ring-inset ${
            s.closedAt ? 'bg-slate-100 text-slate-700 ring-slate-300' : 'bg-teal-50 text-teal-900 ring-teal-200'
          }`}
        >
          {s.closedAt ? 'נסגרה' : 'פתוחה'}
        </span>
      </p>
      <p className="text-sm text-navy-600">
        נפתחה <span className="ltr-nums">{formatDate(s.openedAt)}</span> · {s.openedBy}
        {s.closedAt ? (
          <>
            {' '}
            · נסגרה <span className="ltr-nums">{formatDate(s.closedAt)}</span>
          </>
        ) : null}
      </p>
      <SummaryLine summary={s.summary} />
    </li>
  );
}

/**
 * "ספירות מלאי" (Phase 5d): the open stocktakes first, then the history. Used by the "ספירת מלאי" page
 * (phones and anyone who counts) and by the tab of "ספירת מלאי והזמנות" (computers, managers).
 */
export function StocktakeList() {
  const list = useStocktakes();
  const canManage = useCan('stocktake.manage');
  const [creating, setCreating] = useState(false);
  const openOnes = (list.data ?? []).filter((s) => !s.closedAt);
  const closed = (list.data ?? []).filter((s) => s.closedAt);
  return (
    <div className="space-y-6">
      {canManage ? (
        <button type="button" className={buttonClass('primary')} onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" className="size-5" />
          ספירה חדשה
        </button>
      ) : null}
      {list.isPending ? (
        <LoadingState label="טוען ספירות…" />
      ) : list.isError ? (
        <ErrorState onRetry={() => void list.refetch()} />
      ) : (
        <>
          <section className={cardClass} aria-labelledby="open-stocktakes">
            <h2 id="open-stocktakes" className="flex items-center gap-2 border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
              <ClipboardCheck aria-hidden="true" className="size-5" />
              ספירות פתוחות
            </h2>
            {openOnes.length === 0 ? (
              <EmptyState title="אין ספירה פתוחה" description={canManage ? 'ספירה נפתחת בכפתור "ספירה חדשה".' : 'ספירה נפתחת על ידי מנהל/ת פיזיותרפיה או ההנהלה.'} />
            ) : (
              <ul className="divide-y divide-navy-100" data-open-stocktakes>
                {openOnes.map((s) => (
                  <Row key={s.id} s={s} />
                ))}
              </ul>
            )}
          </section>
          {closed.length ? (
            <section className={cardClass} aria-labelledby="stocktake-history">
              <h2 id="stocktake-history" className="border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
                היסטוריית ספירות
              </h2>
              <ul className="divide-y divide-navy-100" data-stocktake-history>
                {closed.map((s) => (
                  <Row key={s.id} s={s} />
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
      {creating ? <OpenStocktakeDialog onClose={() => setCreating(false)} /> : null}
    </div>
  );
}
