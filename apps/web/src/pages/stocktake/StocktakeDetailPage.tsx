import {
  countResultText,
  STOCKTAKE_RESULT_LABELS,
  stocktakeTitle,
  type StocktakeItemView,
  type StocktakeResult,
 whereaboutsText, type StocktakeChairWhereabouts,} from '@galgalook/shared';
import { ArrowRight, Lock, ScanLine } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { useCloseStocktake, useCountStocktake, useStocktake, useUncountStocktake } from '../../api/stocktakes.ts';
import { useCan } from '../../auth/useCan.ts';
import { Field } from '../../components/Field.tsx';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { useIsPhone } from '../../lib/device.ts';
import { formatDate } from '../../lib/format.ts';
import { CountPlace } from './CountPlace.tsx';
import { StocktakeScanner } from './StocktakeScanner.tsx';
import { SummaryLine } from './StocktakeList.tsx';

const RESULT_STYLES: Record<StocktakeResult, string> = {
  here: 'bg-teal-50 text-teal-900 ring-teal-200',
  elsewhere: 'bg-amber-50 text-amber-900 ring-amber-300',
  not_counted: 'bg-red-50 text-red-900 ring-red-200',
  unknown: 'bg-slate-100 text-slate-700 ring-slate-300',
};
/** The order of the sections: what needs checking first. */
const SECTION_ORDER: StocktakeResult[] = ['not_counted', 'elsewhere', 'unknown', 'here'];

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');


/**
 * One stocktake (Phase 5d): the summary, counting (phones: "סריקת ברקודים"; everyone: a code field and
 * ticks in the list), and "סגירת הספירה" (stocktake.manage) with the summary kept. In a
 * whole-institution stocktake the place counted now is chosen first. Nothing changes a chair.
 */
export function StocktakeDetailPage() {
  const { id } = useParams();
  const stocktake = useStocktake(id);
  const catalogs = useCatalogs();
  const count = useCountStocktake(id ?? '');
  const uncount = useUncountStocktake(id ?? '');
  const canManage = useCan('stocktake.manage');
  const phone = useIsPhone();
  const toast = useToast();
  const back = '/stocktake';
  const [place, setPlace] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [closing, setClosing] = useState(false);

  const backLink = (
    <Link to={back} className="mb-4 inline-flex min-h-11 items-center gap-1 text-navy-700 hover:text-teal-700">
      <ArrowRight aria-hidden="true" className="size-5" />
      חזרה לספירות
    </Link>
  );
  if (stocktake.isPending) return <>{backLink}<LoadingState label="טוען ספירה…" /></>;
  if (stocktake.isError) {
    return (
      <>
        {backLink}
        {stocktake.error instanceof ApiError && stocktake.error.status === 404 ? <EmptyState title="הספירה לא נמצאה" /> : <ErrorState onRetry={() => void stocktake.refetch()} />}
      </>
    );
  }

  const s = stocktake.data;
  const open = !s.closedAt;
  const whole = s.place === null;
  const places = (catalogs.data?.locations ?? []).filter((l) => l.active);
  const placeId = whole ? place || null : null;
  const placeNeeded = whole && !place;

  const send = async (input: { scannedText?: string; code?: string; wheelchairId?: string }) => {
    const result = await count.mutateAsync({ ...input, locationId: placeId });
    return countResultText(result);
  };
  const addCode = async (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) return setCodeError('יש להזין קוד כיסא');
    try {
      toast.show(await send({ code }), 'success');
      setCode('');
      setCodeError(null);
    } catch (e) {
      setCodeError(errorText(e));
    }
  };
  const toggle = async (item: StocktakeItemView, on: boolean) => {
    if (!item.chair) return;
    try {
      if (on) await send({ wheelchairId: item.chair.id });
      else await uncount.mutateAsync(item.chair.id);
    } catch (e) {
      toast.show(errorText(e), 'error');
    }
  };

  const sections = SECTION_ORDER.map((result) => ({ result, items: s.items.filter((i) => i.result === result) })).filter((g) => g.items.length);

  return (
    <>
      {backLink}
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {stocktakeTitle(s)}
            <span className={`rounded-full px-2.5 py-0.5 text-base font-medium ring-1 ring-inset ${open ? 'bg-teal-50 text-teal-900 ring-teal-200' : 'bg-slate-100 text-slate-700 ring-slate-300'}`}>
              {open ? 'פתוחה' : 'נסגרה'}
            </span>
          </span>
        }
        actions={
          open && canManage ? (
            <button type="button" className={buttonClass('secondary')} onClick={() => setClosing(true)}>
              <Lock aria-hidden="true" className="size-5" />
              סגירת הספירה
            </button>
          ) : null
        }
      />

      <section className={`${cardClass} mb-6 space-y-2 p-4`} aria-label="סיכום" data-stocktake-summary>
        <p className="text-navy-800">
          <span className="ltr-nums">{s.summary.expected}</span> כיסאות אמורים להיות {whole ? 'במוסד' : `ב${s.place!.name}`} · נפתחה{' '}
          <span className="ltr-nums">{formatDate(s.openedAt)}</span> · {s.openedBy}
          {s.closedAt ? (
            <>
              {' '}
              · נסגרה <span className="ltr-nums">{formatDate(s.closedAt)}</span> · {s.closedBy}
            </>
          ) : null}
        </p>
        <SummaryLine summary={s.summary} />
        {s.note ? <p className="text-sm text-navy-700">הערה: {s.note}</p> : null}
        {s.closeNote ? <p className="text-sm text-navy-700">הערה בסגירה: {s.closeNote}</p> : null}
      </section>

      {open ? (
        <section className={`${cardClass} mb-6 space-y-4 p-4`} aria-label="ספירה" data-stocktake-count>
          {whole ? <CountPlace places={places} value={place} onChange={setPlace} /> : null}
          {phone ? (
            <button type="button" className={buttonClass('primary', 'w-full')} disabled={placeNeeded} onClick={() => setScanning(true)}>
              <ScanLine aria-hidden="true" className="size-5" />
              סריקת ברקודים
            </button>
          ) : null}
          <form onSubmit={(e) => void addCode(e)} noValidate className="flex flex-wrap items-end gap-2">
            <div className="min-w-48 flex-1">
              <Field label="הוספה לפי קוד כיסא" error={codeError ?? undefined}>
                {(p) => (
                  <input
                    {...p}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value);
                      setCodeError(null);
                    }}
                    placeholder="WC-5"
                    className={`${inputClass} ltr-nums`}
                    dir="ltr"
                    autoComplete="off"
                    disabled={placeNeeded}
                  />
                )}
              </Field>
            </div>
            <button type="submit" className={buttonClass('secondary')} disabled={placeNeeded || count.isPending}>
              הוספה
            </button>
          </form>
          {placeNeeded ? <p className="text-sm text-navy-600">יש לבחור קודם איפה סופרים.</p> : null}
        </section>
      ) : null}

      <div className="space-y-6">
        {sections.map((g) => (
          <section key={g.result} className={cardClass} aria-labelledby={`result-${g.result}`}>
            <h2 id={`result-${g.result}`} className="flex items-center gap-2 border-b border-navy-100 px-4 py-3 text-lg font-bold text-navy-950">
              {STOCKTAKE_RESULT_LABELS[g.result]}
              <span className="ltr-nums text-base font-normal text-navy-600">({g.items.length})</span>
            </h2>
            <ul className="divide-y divide-navy-100" data-result-section={g.result}>
              {g.items.map((item) => {
                const tickable = open && item.chair && (item.result === 'not_counted' || (item.result === 'here' && item.expectedPlace));
                return (
                  <li key={item.id} data-stocktake-item={item.chair?.assetCode ?? item.scannedText ?? ''} className="flex items-center gap-3 px-4 py-3">
                    {tickable ? (
                      <input
                        type="checkbox"
                        className="size-6 shrink-0 accent-teal-700"
                        checked={item.result === 'here'}
                        disabled={placeNeeded && item.result !== 'here'}
                        aria-label={item.result === 'here' ? `ביטול הסימון של ${item.chair!.assetCode}` : `סימון ${item.chair!.assetCode} כנמצא`}
                        onChange={(e) => void toggle(item, e.target.checked)}
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-950">
                        {item.chair ? (
                          <Link to={`/wheelchairs/${item.chair.id}`} className="ltr-nums hover:text-teal-700 hover:underline">
                            {item.chair.assetCode}
                          </Link>
                        ) : (
                          <span className="break-all font-normal">{item.scannedText}</span>
                        )}
                        {item.chair ? (
                          <span className="font-normal text-navy-700">
                            {item.chair.modelName} · <span className="ltr-nums">{item.chair.seatSizeLabel}</span>
                          </span>
                        ) : null}
                        <span className={`rounded-full px-2 py-0.5 text-sm font-medium ring-1 ring-inset ${RESULT_STYLES[item.result]}`}>{STOCKTAKE_RESULT_LABELS[item.result]}</span>
                      </p>
                      <p className="text-sm text-navy-600">
                        {item.expectedPlace ? `בפתיחת הספירה: ${item.expectedPlace}` : item.chair ? 'לא ברשימה של הספירה' : null}
                        {item.foundPlace ? ` · נמצא ב${item.foundPlace}` : null}
                        {item.countedBy ? ` · ${item.countedBy}` : null}
                      </p>
                      {item.system && (item.result === 'not_counted' || item.result === 'elsewhere') ? (
                        <Whereabouts system={item.system} withLastMove={item.result === 'not_counted'} />
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {sections.length === 0 ? (
          <section className={cardClass}>
            <EmptyState title="אין כיסאות ברשימה" />
          </section>
        ) : null}
      </div>

      {scanning ? (
        <StocktakeScanner
          title={`סריקה – ${stocktakeTitle(s)}`}
          header={whole ? <CountPlace places={places} value={place} onChange={setPlace} /> : null}
          onText={(text) => send({ scannedText: text })}
          onClose={() => setScanning(false)}
        />
      ) : null}
      {closing ? (
        <CloseDialog
          id={s.id}
          summary={<SummaryLine summary={s.summary} />}
          notCounted={s.summary.notCounted}
          toCheck={s.items.filter((i) => i.chair && (i.result === 'not_counted' || i.result === 'elsewhere'))}
          onClose={() => setClosing(false)}
        />
      ) : null}
    </>
  );
}

/** "סגירת הספירה": the summary once more, an optional note; chairs not counted stay "לא נסרק – לבדיקה". */
/**
 * Where the system says the chair is now (2026-12-08): "של [patient] · מחלקת X" or "פנוי ב…", and for a
 * chair not scanned also its last move – to know where to look.
 */
function Whereabouts({ system, withLastMove }: { system: StocktakeChairWhereabouts; withLastMove: boolean }) {
  return (
    <p className="text-sm font-medium text-navy-900" data-whereabouts>
      לפי המערכת עכשיו: {whereaboutsText(system)}
      {withLastMove && system.lastMove ? (
        <span className="block font-normal text-navy-700" data-last-move>
          תנועה אחרונה: <span className="ltr-nums">{formatDate(system.lastMove.at)}</span> ← {system.lastMove.toName}
          {system.lastMove.reason ? ` (${system.lastMove.reason})` : ''}
        </span>
      ) : null}
    </p>
  );
}

function CloseDialog({
  id,
  summary,
  notCounted,
  toCheck,
  onClose,
}: {
  id: string;
  summary: ReactNode;
  notCounted: number;
  /** Chairs not scanned / found elsewhere, with where the system says they are (2026-12-08). */
  toCheck: StocktakeItemView[];
  onClose: () => void;
}) {
  const close = useCloseStocktake(id);
  const toast = useToast();
  const [note, setNote] = useState('');
  const submit = async () => {
    try {
      await close.mutateAsync(note);
      toast.show('הספירה נסגרה והסיכום נשמר בהיסטוריה', 'success');
      onClose();
    } catch (e) {
      toast.show(errorText(e), 'error');
    }
  };
  return (
    <Modal open onClose={onClose} title="סגירת הספירה" role="alertdialog">
      <ModalBody className="space-y-3 pt-2">
        {summary}
        {notCounted ? (
          <p className="rounded-lg bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-300 ring-inset">
            {notCounted === 1 ? 'כיסא אחד לא נסרק' : `${notCounted} כיסאות לא נסרקו`} – הם יישארו "לא נסרק – לבדיקה". שום כיסא לא מסומן כחסר.
          </p>
        ) : null}
        {toCheck.length ? (
          <ul className="space-y-2" aria-label="כיסאות לבדיקה" data-close-details>
            {toCheck.map((i) => (
              <li key={i.id} className="rounded-lg border border-navy-100 px-3 py-2">
                <p className="font-semibold text-navy-950">
                  <Link to={`/wheelchairs/${i.chair!.id}`} className="ltr-nums underline-offset-2 hover:underline">
                    {i.chair!.assetCode}
                  </Link>{' '}
                  <span className="font-normal text-navy-700">· {STOCKTAKE_RESULT_LABELS[i.result]}</span>
                  {i.foundPlace ? <span className="font-normal text-navy-700"> · נמצא ב{i.foundPlace}</span> : null}
                </p>
                {i.system ? <Whereabouts system={i.system} withLastMove={i.result === 'not_counted'} /> : null}
              </li>
            ))}
          </ul>
        ) : null}
        <Field label="הערה (רשות)">
          {(p) => <input {...p} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} autoComplete="off" />}
        </Field>
        <p className="text-sm text-navy-600">אחרי הסגירה אי אפשר להוסיף ספירות.</p>
      </ModalBody>
      <ModalFooter>
        <button type="button" data-autofocus className={buttonClass('secondary')} onClick={onClose}>
          חזרה
        </button>
        <button type="button" className={buttonClass('primary')} disabled={close.isPending} onClick={() => void submit()}>
          סגירת הספירה
        </button>
      </ModalFooter>
    </Modal>
  );
}

