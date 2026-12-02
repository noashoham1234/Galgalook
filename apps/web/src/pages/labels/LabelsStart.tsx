import { Accessibility, ArrowRight, Printer, QrCode, UserRound } from 'lucide-react';
import { useId, useState } from 'react';
import { useCatalogs, useWheelchairList } from '../../api/hooks.ts';
import { usePatients } from '../../api/patients.ts';
import { SearchField } from '../../components/SearchField.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';

const checkbox = 'size-5 shrink-0 accent-teal-700';

function toggle(set: ReadonlySet<string>, id: string, on: boolean): Set<string> {
  const next = new Set(set);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

/** "מדבקות שם": a department, then its patients (several together). */
function PickPatients({ onDone }: { onDone: (ids: string[]) => void }) {
  const catalogs = useCatalogs();
  const [departmentId, setDepartmentId] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const patients = usePatients({ departmentId: departmentId || undefined, status: 'active' });
  const selectId = useId();
  const list = departmentId ? (patients.data ?? []) : [];
  const allOn = list.length > 0 && list.every((p) => selected.has(p.id));
  return (
    <section className={`${cardClass} space-y-4 p-4 sm:p-6`} aria-label="בחירת מטופלים">
      <div className="flex flex-col gap-1.5 sm:max-w-xs">
        <label htmlFor={selectId} className="font-medium text-navy-900">
          מחלקה
        </label>
        <select id={selectId} className={inputClass} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
          <option value="">בחרו מחלקה</option>
          {catalogs.data?.departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>
      {!departmentId ? null : patients.isPending ? (
        <LoadingState label="טוען מטופלים…" />
      ) : patients.isError ? (
        <ErrorState onRetry={() => void patients.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState title="אין מטופלים במחלקה" />
      ) : (
        <>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-navy-900">
            <input
              type="checkbox"
              className={checkbox}
              checked={allOn}
              onChange={(e) => setSelected((s) => list.reduce((acc, p) => toggle(acc, p.id, e.target.checked), new Set(s)))}
            />
            בחירת כל המטופלים במחלקה
          </label>
          <ul className="divide-y divide-navy-100" aria-label="מטופלים">
            {list.map((p) => (
              <li key={p.id}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2 text-navy-900">
                  <input type="checkbox" className={checkbox} checked={selected.has(p.id)} onChange={(e) => setSelected((s) => toggle(s, p.id, e.target.checked))} />
                  {p.displayName}
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      <button type="button" className={buttonClass('primary')} disabled={selected.size === 0} onClick={() => onDone([...selected])}>
        <Printer aria-hidden="true" className="size-5" />
        {selected.size === 0 ? 'בחרו מטופלים' : `הדפסת ${selected.size === 1 ? 'מדבקה אחת' : `${selected.size} מדבקות`}`}
      </button>
    </section>
  );
}

/** "ברקודים לכיסאות": search and choose chairs (several together; the choice stays while searching). */
function PickChairs({ onDone }: { onDone: (ids: string[]) => void }) {
  const [q, setQ] = useState<string | undefined>(undefined);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const chairs = useWheelchairList({ q, sortDir: 'desc', hideRetired: true, pageSize: 30 });
  return (
    <section className={`${cardClass} space-y-4 p-4 sm:p-6`} aria-label="בחירת כיסאות">
      <SearchField label="חיפוש כיסא" placeholder="קוד כיסא, שם מטופל/ת או דגם" value={q} onChange={setQ} />
      {chairs.isPending ? (
        <LoadingState label="טוען כיסאות…" />
      ) : chairs.isError ? (
        <ErrorState onRetry={() => void chairs.refetch()} />
      ) : chairs.data.items.length === 0 ? (
        <EmptyState title="לא נמצאו כיסאות" />
      ) : (
        <ul className="divide-y divide-navy-100" aria-label="כיסאות">
          {chairs.data.items.map((c) => (
            <li key={c.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2 text-navy-900">
                <input
                  type="checkbox"
                  className={checkbox}
                  aria-label={`בחירת ${c.assetCode}`}
                  checked={selected.has(c.id)}
                  onChange={(e) => setSelected((s) => toggle(s, c.id, e.target.checked))}
                />
                <span>
                  <span className="ltr-nums font-semibold">{c.assetCode}</span>
                  <span className="text-navy-700">
                    {' · '}
                    {c.modelName} · <span className="ltr-nums">{c.seatSizeLabel}</span>
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className={buttonClass('primary')} disabled={selected.size === 0} onClick={() => onDone([...selected])}>
        <Printer aria-hidden="true" className="size-5" />
        {selected.size === 0 ? 'בחרו כיסאות' : `הדפסת ${selected.size === 1 ? 'ברקוד אחד' : `${selected.size} ברקודים`}`}
      </button>
    </section>
  );
}

/**
 * The start of "הדפסת מדבקות" (4R-f, 2026-12-02; computers and phones): two buttons –
 * "מדבקות שם" (a department → its patients) or "ברקודים לכיסאות" (chairs). The choice goes
 * into the address (?patients=… / ?chairs=…) and the print screen takes over.
 */
export function LabelsStart({ onPatients, onChairs }: { onPatients: (ids: string[]) => void; onChairs: (ids: string[]) => void }) {
  const [mode, setMode] = useState<'names' | 'chairs' | null>(null);
  if (mode === null) {
    return (
      <div className="grid gap-4 sm:grid-cols-2" data-labels-start>
        <button type="button" onClick={() => setMode('names')} className={`${cardClass} flex min-h-28 items-center gap-4 p-5 text-start hover:shadow-md`}>
          <UserRound aria-hidden="true" className="size-9 shrink-0 text-teal-700" />
          <span>
            <span className="block text-xl font-bold text-navy-950">מדבקות שם</span>
            <span className="block text-navy-700">בוחרים מחלקה ומטופלים</span>
          </span>
        </button>
        <button type="button" onClick={() => setMode('chairs')} className={`${cardClass} flex min-h-28 items-center gap-4 p-5 text-start hover:shadow-md`}>
          <QrCode aria-hidden="true" className="size-9 shrink-0 text-teal-700" />
          <span>
            <span className="block text-xl font-bold text-navy-950">ברקודים לכיסאות</span>
            <span className="block text-navy-700">בוחרים כיסאות</span>
          </span>
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <button type="button" className="inline-flex min-h-11 items-center gap-1 text-navy-700 hover:text-teal-700" onClick={() => setMode(null)}>
        <ArrowRight aria-hidden="true" className="size-5" />
        חזרה
      </button>
      <h2 className="flex items-center gap-2 text-xl font-bold text-navy-950">
        {mode === 'names' ? <UserRound aria-hidden="true" className="size-6 text-teal-700" /> : <Accessibility aria-hidden="true" className="size-6 text-teal-700" />}
        {mode === 'names' ? 'מדבקות שם' : 'ברקודים לכיסאות'}
      </h2>
      {mode === 'names' ? <PickPatients onDone={onPatients} /> : <PickChairs onDone={onChairs} />}
    </div>
  );
}
