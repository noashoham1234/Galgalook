import {
  ASSIGNMENT_MESSAGES,
  chairAssignProblem,
  formatSeatSize,
  type PatientActiveRequest,
  type PatientListItem,
  type WheelchairListItem,
  type WheelchairQuery,
} from '@galgalook/shared';
import { Check, ClipboardPlus, ScanLine } from 'lucide-react';
import { useCallback, useId, useState, type ReactNode } from 'react';
import { useCatalogs, useWheelchairList } from '../../api/hooks.ts';
import type { WheelchairDetail } from '../../api/index.ts';
import { usePatients } from '../../api/patients.ts';
import { PlaceDot } from '../../components/PlaceColor.tsx';
import { SearchField } from '../../components/SearchField.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { buttonClass, inputClass } from '../../components/ui.ts';
import { useIsPhone } from '../../lib/device.ts';
import { ScanChairDialog } from './ScanChairDialog.tsx';

/** A chair chosen in a picker (from the list or by scanning its label). */
export interface PickedChair {
  id: string;
  assetCode: string;
  modelName: string;
  seatSizeLabel: string;
  /** The storage room it is in now. */
  locationName: string | null;
  /** Whose chair it is now (an assigned chair chosen in the transfer chain); null = from storage. */
  holder?: { id: string; displayName: string; departmentName: string; active: boolean } | null;
}

/** A patient chosen in a picker. */
export interface PickedPatient {
  id: string;
  displayName: string;
  departmentName: string;
  /** The chair the patient has now (only filled by the "any patient" picker and the board). */
  currentChair?: { id: string; assetCode: string; modelName?: string; seatSizeLabel?: string } | null;
}

/** One option row: a big button that reads as a radio choice. */
function Option({ selected, onSelect, children, label }: { selected: boolean; onSelect: () => void; children: ReactNode; label: string }) {
  return (
    <li role="none">
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        aria-label={label}
        onClick={onSelect}
        className={`flex min-h-12 w-full items-center gap-3 rounded-lg border-2 px-3 py-2 text-start ${
          selected ? 'border-teal-700 bg-teal-50' : 'border-transparent hover:bg-navy-50'
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${selected ? 'border-teal-700 bg-teal-700 text-white' : 'border-navy-300'}`}
        >
          {selected ? <Check className="size-4" /> : null}
        </span>
        <span className="min-w-0 flex-1">{children}</span>
      </button>
    </li>
  );
}

/**
 * Chairs to choose, with search and model / size filters: available ones ("זמין": active,
 * ready, unassigned) and – in the transfer chain (`allowAssigned`, 2026-12-02) – also chairs
 * of other patients ("משויך", ready). On a phone, "סריקת כיסא" reads the label of the chair
 * in front of the user.
 */
export function ChairPicker({
  selected,
  onSelect,
  top,
  request,
  error,
  onRequestChair,
  allowAssigned = false,
  excludeIds = [],
  excludeHolderIds = [],
  offered,
}: {
  /** Offer "זמין / משויך" (the transfer chain). */
  allowAssigned?: boolean;
  /** Chairs already in the chain (never offered again). */
  excludeIds?: string[];
  /** Patients already in the chain: their chairs are not offered. */
  excludeHolderIds?: string[];
  /** One chair offered first (the first patient's old chair, freed by the chain). */
  offered?: { chair: PickedChair; label: string };
  selected: PickedChair | null;
  onSelect: (chair: PickedChair) => void;
  /** "יש לבחור כיסא" after "המשך" without a choice. */
  error?: string | null;
  /**
   * "אין כיסא מתאים? בקשה לכיסא" (2026-12-01): offered under the list, and as the main
   * button when the search / filters found nothing. Gets the model + size chosen in the filters.
   */
  onRequestChair?: (filters: { modelId: string; seatSizeId: string }) => void;
  /** Shown above the list (e.g. chairs that match a request – Phase 4d). */
  top?: ReactNode;
  /**
   * The patient's active chair request (4d): chairs of exactly its model + size
   * are shown first, as a suggestion only (not a clinical recommendation).
   */
  request?: PatientActiveRequest | null;
}) {
  const catalogs = useCatalogs();
  const phone = useIsPhone();
  const [q, setQ] = useState<string | undefined>(undefined);
  const [modelId, setModelId] = useState('');
  const [seatSizeId, setSeatSizeId] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanProblem, setScanProblem] = useState<string | null>(null);
  const [kind, setKind] = useState<'available' | 'assigned'>('available');
  const query: WheelchairQuery = {
    statuses: [kind],
    q,
    modelId: modelId || undefined,
    seatSizeIds: seatSizeId ? [seatSizeId] : undefined,
    pageSize: 100,
  };
  const chairs = useWheelchairList(query);
  // Without a request this is the same query as above (no extra call).
  const matching = useWheelchairList(
    request ? { statuses: ['available'], modelId: request.modelId, seatSizeIds: [request.seatSizeId], pageSize: 100 } : query,
  );
  const renderChair = (c: WheelchairListItem) => <ChairOptionRow key={c.id} c={c} selected={selected?.id === c.id} onSelect={onSelect} />;
  const offeredHere = (c: WheelchairListItem) =>
    c.ownership !== 'private' && !excludeIds.includes(c.id) && c.id !== offered?.chair.id && !(c.patient && excludeHolderIds.includes(c.patient.id));
  const shown = (chairs.data?.items ?? []).filter(offeredHere);
  // The request's matching chairs are a suggestion among the AVAILABLE chairs only.
  const showMatching = Boolean(request) && kind === 'available';
  const matchingIds = new Set(showMatching && matching.data ? matching.data.items.filter(offeredHere).map((c) => c.id) : []);
  const modelSelectId = useId();
  const sizeSelectId = useId();

  const onScanned = useCallback(
    (detail: WheelchairDetail) => {
      setScanning(false);
      const holder = detail.currentAssignment;
      const problem = detail.wheelchair.ownership === 'private'
        ? ASSIGNMENT_MESSAGES.privateChair
        : holder && allowAssigned
          ? excludeHolderIds.includes(holder.patientId) || excludeIds.includes(detail.wheelchair.id)
            ? ASSIGNMENT_MESSAGES.chainRepeat
            : chairAssignProblem({ lifecycle: detail.wheelchair.lifecycle, condition: detail.wheelchair.condition, hasActiveAssignment: false })
          : chairAssignProblem({
              lifecycle: detail.wheelchair.lifecycle,
              condition: detail.wheelchair.condition,
              hasActiveAssignment: Boolean(holder),
            });
      if (problem) {
        setScanProblem(`${detail.wheelchair.assetCode}: ${problem}`);
        return;
      }
      setScanProblem(null);
      onSelect({
        id: detail.wheelchair.id,
        assetCode: detail.wheelchair.assetCode,
        modelName: detail.model?.name ?? '',
        seatSizeLabel: detail.seatSize ? formatSeatSize(detail.seatSize) : '',
        locationName: detail.location?.name ?? null,
        holder: holder
          ? { id: holder.patientId, displayName: holder.patientDisplayName, departmentName: holder.patientDepartmentName, active: !holder.patientLeft }
          : null,
      });
    },
    [onSelect, allowAssigned, excludeHolderIds, excludeIds],
  );

  return (
    <div className="space-y-3">
      {phone ? (
        <div className="space-y-2">
          <button type="button" className={buttonClass('primary', 'w-full')} onClick={() => setScanning(true)}>
            <ScanLine aria-hidden="true" className="size-5" />
            סריקת כיסא
          </button>
          {scanProblem ? (
            <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200">
              {scanProblem}
            </p>
          ) : null}
          <p className="text-center text-sm text-navy-600">או בחירה מהרשימה:</p>
        </div>
      ) : null}
      {allowAssigned ? (
        <div role="radiogroup" aria-label="אילו כיסאות להציג" data-chair-kind className="inline-flex gap-1 rounded-xl bg-navy-50 p-1">
          {(
            [
              ['available', 'זמין'],
              ['assigned', 'משויך'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              onClick={() => setKind(value)}
              className={`min-h-11 rounded-lg px-4 font-medium ${kind === value ? 'bg-navy-900 text-white' : 'bg-white text-navy-800 ring-1 ring-navy-200 ring-inset hover:bg-navy-50'}`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <SearchField label="חיפוש כיסא" placeholder={kind === 'assigned' ? 'קוד כיסא, דגם או שם מטופל/ת' : 'קוד כיסא או דגם'} value={q} onChange={setQ} />
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={modelSelectId} className="font-medium text-navy-900">
            דגם
          </label>
          <select id={modelSelectId} className={inputClass} value={modelId} onChange={(e) => setModelId(e.target.value)}>
            <option value="">כל הדגמים</option>
            {catalogs.data?.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={sizeSelectId} className="font-medium text-navy-900">
            מידה
          </label>
          <select id={sizeSelectId} className={inputClass} value={seatSizeId} onChange={(e) => setSeatSizeId(e.target.value)}>
            <option value="">כל המידות</option>
            {catalogs.data?.seatSizes.map((s) => (
              <option key={s.id} value={s.id}>
                {formatSeatSize(s)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {top}
      {offered ? (
        <section aria-label={offered.label} className="space-y-1 rounded-xl border-2 border-teal-200 bg-teal-50/50 p-3" data-offered-chair>
          <h3 className="font-bold text-navy-950">{offered.label}</h3>
          <ul role="radiogroup" aria-label={offered.label}>
            <Option selected={selected?.id === offered.chair.id} label={`${offered.label}: ${offered.chair.assetCode}`} onSelect={() => onSelect(offered.chair)}>
              <span className="block font-semibold text-navy-950">
                <span className="ltr-nums">{offered.chair.assetCode}</span>
              </span>
              {offered.chair.modelName ? (
                <span className="block text-navy-800">
                  <span className="whitespace-nowrap">{offered.chair.modelName}</span> · <span className="ltr-nums whitespace-nowrap">{offered.chair.seatSizeLabel}</span>
                </span>
              ) : null}
            </Option>
          </ul>
        </section>
      ) : null}
      {error ? (
        <p role="alert" data-invalid="true" tabIndex={-1} className="font-medium text-red-700">
          {error}
        </p>
      ) : null}
      {/* Never offer a list from memory: wait for a fresh one when the picker opens (a chair may have just been taken). */}
      {chairs.isPending || !chairs.isFetchedAfterMount ? (
        <LoadingState label="טוען כיסאות פנויים…" />
      ) : chairs.isError ? (
        <ErrorState onRetry={() => void chairs.refetch()} />
      ) : (
        <>
          {showMatching && request ? (
            <section aria-labelledby="matching-title" data-matching className="space-y-2 rounded-xl border-2 border-teal-200 bg-teal-50/50 p-3">
              <h3 id="matching-title" className="font-bold text-navy-950">
                תואמים לבקשה (דגם ומידה): {request.modelName} · <span className="ltr-nums">{request.seatSizeLabel}</span>
              </h3>
              <p className="text-sm text-navy-700">הצעה לפי הדגם והמידה שבבקשה בלבד – לא המלצה קלינית. ההחלטה שלך.</p>
              {!matching.isFetchedAfterMount ? (
                <LoadingState label="מחפשים כיסאות תואמים…" />
              ) : matchingIds.size === 0 ? (
                <p className="font-medium text-navy-800">אין כרגע כיסא פנוי תואם.</p>
              ) : (
                <ul role="radiogroup" aria-label="כיסאות תואמים לבקשה" className="space-y-1">
                  {matching.data!.items.map(renderChair)}
                </ul>
              )}
            </section>
          ) : null}
          {shown.length === 0 && onRequestChair && kind === 'available' ? (
            // Nothing found: the request is the way forward, shown big instead of an empty list.
            <div data-no-chairs className="space-y-3 rounded-xl border-2 border-dashed border-navy-200 p-4 text-center">
              <p className="text-lg font-semibold text-navy-950">לא נמצאו כיסאות פנויים מתאימים.</p>
              <button type="button" className={buttonClass('primary')} onClick={() => onRequestChair({ modelId, seatSizeId })}>
                <ClipboardPlus aria-hidden="true" className="size-5" />
                בקשה לכיסא
              </button>
            </div>
          ) : shown.filter((c) => !matchingIds.has(c.id)).length === 0 ? (
            showMatching ? null : (
              <EmptyState
                title={kind === 'assigned' ? 'אין כיסאות משויכים מתאימים' : 'אין כיסאות פנויים מתאימים'}
                description="נסו לשנות את החיפוש או את הסינון."
              />
            )
          ) : (
            <>
              {showMatching ? <h3 className="font-bold text-navy-950">שאר הכיסאות הפנויים</h3> : null}
              <ul role="radiogroup" aria-label={kind === 'assigned' ? 'כיסאות משויכים' : 'כיסאות פנויים'} className="space-y-1">
                {shown.filter((c) => !matchingIds.has(c.id)).map(renderChair)}
              </ul>
            </>
          )}
          {onRequestChair && shown.length > 0 ? (
            <button
              type="button"
              className="min-h-11 font-medium text-teal-800 underline underline-offset-2"
              onClick={() => onRequestChair({ modelId, seatSizeId })}
            >
              אין כיסא מתאים? בקשה לכיסא
            </button>
          ) : null}
        </>
      )}
      {scanning ? <ScanChairDialog onFound={onScanned} onClose={() => setScanning(false)} /> : null}
    </div>
  );
}

function ChairOptionRow({ c, selected, onSelect }: { c: WheelchairListItem; selected: boolean; onSelect: (chair: PickedChair) => void }) {
  return (
            <Option
              selected={selected}
              label={`${c.assetCode} · ${c.modelName} · ${c.seatSizeLabel} · ${c.patient ? `של ${c.patient.displayName}` : (c.location?.name ?? '')}`}
              onSelect={() =>
                onSelect({
                  id: c.id,
                  assetCode: c.assetCode,
                  modelName: c.modelName,
                  seatSizeLabel: c.seatSizeLabel,
                  locationName: c.patient ? null : (c.location?.name ?? null),
                  holder: c.patient ? { ...c.patient } : null,
                })
              }
            >
              <span className="block font-semibold text-navy-950">
                <span className="ltr-nums">{c.assetCode}</span>
              </span>
              {/* Model and size never split over two lines (no dangling "·" on a phone). */}
              <span className="block text-navy-800">
                <span className="whitespace-nowrap">{c.modelName}</span> · <span className="ltr-nums whitespace-nowrap">{c.seatSizeLabel}</span>
              </span>
              <span className="block text-sm text-navy-600">
                {c.patient ? `של ${c.patient.displayName} · מחלקת ${c.patient.departmentName}` : c.location?.name}
              </span>
            </Option>
  );
}

/**
 * Patients who can get a chair: in the institution and without a chair
 * (a patient with a chair gets another one through "החלפת כיסא").
 * mode "any" (moving a chair between patients): every patient in the institution
 * except `excludeId`; a patient with a chair is shown with it (that is a replacement).
 */
export function PatientPicker({
  selected,
  onSelect,
  mode = 'withoutChair',
  excludeId,
  error,
}: {
  selected: PickedPatient | null;
  onSelect: (p: PickedPatient) => void;
  /** "יש לבחור מטופל/ת" after "המשך" without a choice. */
  error?: string | null;
  mode?: 'withoutChair' | 'any';
  excludeId?: string;
}) {
  const catalogs = useCatalogs();
  const [q, setQ] = useState<string | undefined>(undefined);
  const [departmentId, setDepartmentId] = useState('');
  const patients = usePatients({ q, departmentId: departmentId || undefined, status: 'active' });
  const departmentSelectId = useId();
  const withoutChair = (patients.data ?? []).filter((p: PatientListItem) => (mode === 'any' ? p.id !== excludeId : !p.currentChair));
  const listLabel = mode === 'any' ? 'מטופלים במוסד' : 'מטופלים בלי כיסא';
  const color = (id: string) => catalogs.data?.locations.find((l) => l.departmentId === id)?.color;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <SearchField label="חיפוש מטופל/ת" placeholder="שם משפחה או שם פרטי" value={q} onChange={setQ} />
        <div className="flex flex-col gap-1.5 sm:w-44">
          <label htmlFor={departmentSelectId} className="font-medium text-navy-900">
            מחלקה
          </label>
          <select id={departmentSelectId} className={inputClass} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">כל המחלקות</option>
            {catalogs.data?.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-sm text-navy-600">
        {mode === 'any'
          ? 'מוצגים מטופלים שנמצאים במוסד. מי שיש לו/ה כבר כיסא – הכיסא שלו/ה יוחזר למחסן (החלפה).'
          : 'מוצגים מטופלים שנמצאים במוסד ואין להם כיסא. להחלפת כיסא – מדף המטופל/ת.'}
      </p>
      {error ? (
        <p role="alert" data-invalid="true" tabIndex={-1} className="font-medium text-red-700">
          {error}
        </p>
      ) : null}
      {patients.isPending || !patients.isFetchedAfterMount ? (
        <LoadingState label="טוען מטופלים…" />
      ) : patients.isError ? (
        <ErrorState onRetry={() => void patients.refetch()} />
      ) : withoutChair.length === 0 ? (
        <EmptyState title={mode === 'any' ? 'לא נמצאו מטופלים' : 'לא נמצאו מטופלים בלי כיסא'} description="נסו לשנות את החיפוש או את המחלקה." />
      ) : (
        <ul role="radiogroup" aria-label={listLabel} className="space-y-1">
          {withoutChair.map((p) => (
            <Option
              key={p.id}
              selected={selected?.id === p.id}
              label={`${p.displayName} · מחלקת ${p.departmentName}`}
              onSelect={() =>
                onSelect({
                  id: p.id,
                  displayName: p.displayName,
                  departmentName: p.departmentName,
                  currentChair: p.currentChair ? { id: p.currentChair.id, assetCode: p.currentChair.assetCode } : null,
                })
              }
            >
              <span className="block font-semibold text-navy-950">{p.displayName}</span>
              <span className="flex items-center gap-1.5 text-sm text-navy-600">
                {color(p.departmentId) ? <PlaceDot color={color(p.departmentId)!} /> : null}
                מחלקת {p.departmentName}
                {mode === 'any' && p.currentChair ? (
                  <>
                    {' · יש כיסא: '}
                    <span className="ltr-nums">{p.currentChair.assetCode}</span>
                  </>
                ) : null}
              </span>
            </Option>
          ))}
        </ul>
      )}
    </div>
  );
}
