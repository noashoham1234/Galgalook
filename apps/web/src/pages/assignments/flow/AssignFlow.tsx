import { ASSIGNMENT_MESSAGES, chairAssignProblem, formatSeatSize, type WheelchairListItem } from '@galgalook/shared';
import {
  Accessibility,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  ClipboardPlus,
  Clock,
  ScanLine,
  Star,
  UserRound,
  Warehouse,
  Wrench,
} from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import { usePatient, useChainChairs } from '../../../api/assignments.ts';
import { useCatalogs, useWheelchairList } from '../../../api/hooks.ts';
import { ApiError } from '../../../api/http.ts';
import { useInstitutionSettings } from '../../../api/institution.ts';
import type { WheelchairDetail } from '../../../api/index.ts';
import { usePatients } from '../../../api/patients.ts';
import { useCan } from '../../../auth/useCan.ts';
import { Modal, ModalBody, ModalFooter } from '../../../components/Modal.tsx';
import { SearchField } from '../../../components/SearchField.tsx';
import { ErrorState, LoadingState } from '../../../components/States.tsx';
import { buttonClass } from '../../../components/ui.ts';
import { focusFirstError } from '../../../lib/focusError.ts';
import { RequestDialog } from '../../requests/RequestParts.tsx';
import { openMaintenanceForm } from '../../repairs/maintenanceForm.ts';
import { usePatientActiveRequest } from '../../../api/chairRequests.ts';
import { DialogAlert, NoteField, StorageChoice } from '../AssignmentFields.tsx';
import { RequestQuestion } from '../RequestQuestion.tsx';
import { useChainToast } from './useChainToast.ts';
import { ScanChairDialog } from '../ScanChairDialog.tsx';
import {
  fitsTarget,
  rankFreeChairs,
  reviewOf,
  stepLabel,
  targetFor,
  toFlowChair,
  type FlowChair,
  type FlowLink,
  type FlowPatient,
  type FlowTarget,
  type OldChairPlan,
} from './flowLogic.ts';

/**
 * "One door" (2026-12-09): the ONE flow for every assignment, replacement and transfer. It starts
 * from a patient (P0) – "שיוך כיסא" / "החלפת כיסא" – and asks one question at a time:
 *   1. "איזה כיסא לשייך ל[שם]?" – the chairs that suit first;
 *   2. a chair of another patient → "מה יהיה עם [שם]?" (another chair now / waiting / swap);
 *   3. a replacement → "מה לעשות עם [הכיסא הקודם]?" (storage / repair / another patient);
 *   4. "לבדוק לפני ששומרים" – before ← after, note, the name labels – and "כן, לשמור".
 * Nothing is saved before "כן, לשמור"; then everything is saved together (POST /assignments/chain).
 * Computer: a panel on the left (the list stays in view); phone: a sheet from the bottom.
 */

type Step = 'pick' | 'holder' | 'old' | 'review';

interface State {
  step: Step;
  links: FlowLink[];
  /** Whom step 1 chooses for now (P0, then a holder who needs another chair). */
  current: FlowPatient;
  oldPlan: OldChairPlan | null;
}

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'השמירה נכשלה. נסו שוב.');

export function AssignFlow({ patient: given, initialChair, onClose }: { patient: FlowPatient; initialChair?: FlowChair; onClose: () => void }) {
  // "מתאים ל…" and the open request come with the patient, or from their record.
  const record = usePatient(given.fit === undefined || given.activeRequest === undefined ? given.id : undefined);
  const patient: FlowPatient = {
    ...given,
    fit: given.fit !== undefined ? given.fit : (record.data?.fit ?? null),
    activeRequest:
      given.activeRequest !== undefined
        ? given.activeRequest
        : record.data?.activeRequest
          ? { modelName: record.data.activeRequest.modelName, seatSizeLabel: record.data.activeRequest.seatSizeLabel }
          : null,
  };
  const oldChair = patient.currentChair ?? null;
  const isOld = (c: FlowChair) => oldChair !== null && c.id === oldChair.id;
  const afterPick = (links: FlowLink[]): Step => {
    const last = links.at(-1)!.chair;
    if (last.holder && !isOld(last)) return 'holder';
    return oldChair && !links.some((l) => isOld(l.chair)) ? 'old' : 'review';
  };
  const start: State = initialChair
    ? { step: afterPick([{ patient, chair: initialChair }]), links: [{ patient, chair: initialChair }], current: patient, oldPlan: null }
    : { step: 'pick', links: [], current: patient, oldPlan: null };
  const [state, setState] = useState<State>(start);
  const [history, setHistory] = useState<State[]>([]);
  const [requesting, setRequesting] = useState(false);
  const go = (next: State) => {
    setHistory((h) => [...h, state]);
    setState(next);
  };
  const back = () => {
    const previous = history.at(-1);
    if (!previous) return onClose();
    setHistory((h) => h.slice(0, -1));
    setState(previous);
  };

  if (requesting) return <RequestDialog patient={patient} onClose={onClose} />;

  // The questions so far and the ones known to come: numbered only when there are two or more.
  const asked = history.filter((s) => s.step !== 'review').length + (state.step === 'review' ? 0 : 1);
  const oldPending = Boolean(oldChair) && !state.links.some((l) => isOld(l.chair)) && state.step !== 'old' && state.step !== 'review';
  const total = asked + (oldPending ? 1 : 0);
  const progress = state.step === 'review' ? null : stepLabel(asked, total);

  const title = oldChair ? `החלפת כיסא ל${patient.displayName}` : `שיוך כיסא ל${patient.displayName}`;
  return (
    <Modal open onClose={onClose} title={title} placement="panel" fixedHeight>
      {progress ? <Progress label={progress} value={asked} total={total} /> : null}
      {state.step === 'pick' ? (
        <PickStep
          key={`pick-${state.current.id}-${state.links.length}`}
          p0={patient}
          state={state}
          isOld={isOld}
          backLabel={history.length ? 'חזרה' : 'ביטול'}
          onBack={back}
          onRequest={() => setRequesting(true)}
          nextLabel={(c) =>
            c?.holder && !isOld(c)
              ? `הבא: מה יהיה עם ${c.holder.displayName}`
              : oldChair && !isOld(c ?? ({} as FlowChair)) && !state.links.some((l) => isOld(l.chair))
                ? 'הבא: מה עם הכיסא הקודם'
                : 'הבא: לבדוק ולשמור'
          }
          onPick={(chair) => {
            const links = [...state.links, { patient: state.current, chair }];
            go({ ...state, links, step: afterPick(links) });
          }}
        />
      ) : state.step === 'holder' ? (
        <HolderStep
          p0={patient}
          state={state}
          canSwap={Boolean(oldChair) && state.links.length === 1 && !state.links.some((l) => isOld(l.chair))}
          onBack={back}
          onAnother={(holder) => go({ ...state, step: 'pick', current: holder })}
          onWait={() => go({ ...state, step: oldChair && !state.links.some((l) => isOld(l.chair)) ? 'old' : 'review' })}
          onSwap={(holder) => {
            const old: FlowChair = {
              id: oldChair!.id,
              assetCode: oldChair!.assetCode,
              modelName: oldChair!.modelName ?? '',
              seatSizeLabel: oldChair!.seatSizeLabel ?? '',
              where: `אצל ${patient.displayName}`,
              holder: { id: patient.id, displayName: patient.displayName, departmentName: patient.departmentName, active: true },
            };
            go({ ...state, step: 'review', links: [...state.links, { patient: holder, chair: old }] });
          }}
        />
      ) : state.step === 'old' ? (
        <OldChairStep p0={patient} state={state} onBack={back} onDone={(oldPlan) => go({ ...state, oldPlan, step: 'review' })} />
      ) : (
        <ReviewStep p0={patient} state={state} onBack={back} onSaved={onClose} />
      )}
    </Modal>
  );
}

function Progress({ label, value, total }: { label: string; value: number; total: number }) {
  return (
    <div className="mb-2 space-y-1" data-flow-progress>
      <p className="text-sm font-medium text-navy-700">{label}</p>
      <div role="progressbar" aria-label={label} aria-valuemin={1} aria-valuemax={total} aria-valuenow={value} className="h-2 overflow-hidden rounded-full bg-navy-100">
        <div className="h-full rounded-full bg-teal-700" style={{ width: `${(value / total) * 100}%` }} />
      </div>
    </div>
  );
}

const Question = ({ children }: { children: ReactNode }) => (
  <h3 className="text-xl font-bold text-navy-950" data-flow-question>
    {children}
  </h3>
);

function Footer({ backLabel = 'חזרה', onBack, children }: { backLabel?: string; onBack: () => void; children?: ReactNode }) {
  return (
    <ModalFooter>
      <button type="button" className={buttonClass('secondary', 'min-h-12')} onClick={onBack}>
        {backLabel === 'חזרה' ? <ArrowRight aria-hidden="true" className="size-5" /> : null}
        {backLabel}
      </button>
      {children}
    </ModalFooter>
  );
}

// ---------- Step 1: which chair ----------

function ChairCard({ chair, selected, badge, onSelect }: { chair: FlowChair; selected: boolean; badge?: 'best' | 'fits' | null; onSelect: () => void }) {
  return (
    <li role="none">
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        onClick={onSelect}
        data-flow-chair={chair.assetCode}
        className={`flex min-h-16 w-full items-start gap-3 rounded-xl border-2 px-4 py-3 text-start ${
          selected ? 'border-teal-700 bg-teal-50' : 'border-navy-100 bg-white hover:border-navy-300'
        }`}
      >
        <span
          aria-hidden="true"
          className={`mt-1 flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${selected ? 'border-teal-700 bg-teal-700 text-white' : 'border-navy-300'}`}
        >
          {selected ? <Check className="size-4" /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-bold text-navy-950">
            <span className="ltr-nums">{chair.assetCode}</span>
          </span>
          <span className="block text-navy-800">
            <span className="whitespace-nowrap">{chair.modelName}</span> <span className="ltr-nums whitespace-nowrap">{chair.seatSizeLabel}</span>
          </span>
          <span className="block text-sm text-navy-600">{chair.where}</span>
        </span>
        {badge ? (
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold ring-1 ring-inset ${
              badge === 'best' ? 'bg-teal-700 text-white ring-teal-700' : 'bg-teal-50 text-teal-900 ring-teal-300'
            }`}
            data-flow-badge={badge}
          >
            {badge === 'best' ? <Star aria-hidden="true" className="size-4" /> : <Check aria-hidden="true" className="size-4" />}
            {badge === 'best' ? 'הכי מתאים' : 'מתאים'}
          </span>
        ) : null}
      </button>
    </li>
  );
}

function ChairGroup({ title, chairs, selected, onSelect, badges }: { title?: string; chairs: FlowChair[]; selected: FlowChair | null; onSelect: (c: FlowChair) => void; badges?: boolean }) {
  if (chairs.length === 0) return null;
  return (
    <section className="space-y-2" aria-label={title ?? 'כיסאות'}>
      {title ? <h4 className="font-bold text-navy-900">{title}</h4> : null}
      <ul role="radiogroup" aria-label={title ?? 'כיסאות'} className="space-y-2">
        {chairs.map((c, i) => (
          <ChairCard key={c.id} chair={c} selected={selected?.id === c.id} badge={badges ? (i === 0 ? 'best' : 'fits') : null} onSelect={() => onSelect(c)} />
        ))}
      </ul>
    </section>
  );
}

function Folded({ label, children, testId }: { label: string; children: ReactNode; testId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-flow-folded={testId}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-12 w-full items-center justify-between rounded-xl border-2 border-dashed border-navy-200 px-4 font-medium text-navy-900 hover:bg-navy-50">
        {label}
        <ChevronDown aria-hidden="true" className={`size-5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? <div className="mt-2">{children}</div> : null}
    </div>
  );
}

function PickStep({
  p0,
  state,
  isOld,
  backLabel,
  onBack,
  onPick,
  onRequest,
  nextLabel,
}: {
  p0: FlowPatient;
  state: State;
  isOld: (c: FlowChair) => boolean;
  backLabel: string;
  onBack: () => void;
  onPick: (chair: FlowChair) => void;
  onRequest: () => void;
  nextLabel: (c: FlowChair | null) => string;
}) {
  const forFirst = state.current.id === p0.id;
  // A later patient (a holder) – what suits them comes from their own record.
  const holderRecord = usePatient(forFirst ? undefined : state.current.id);
  const target: FlowTarget | null = forFirst ? targetFor(p0) : holderRecord.data ? targetFor({ fit: holderRecord.data.fit, activeRequest: holderRecord.data.activeRequest }) : null;
  const canRequest = useCan('requests.create');
  const [q, setQ] = useState<string | undefined>(undefined);
  const [picked, setPicked] = useState<FlowChair | null>(null);
  const [tried, setTried] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanProblem, setScanProblem] = useState<string | null>(null);

  const usedChairs = new Set(state.links.map((l) => l.chair.id));
  const usedPatients = new Set([...state.links.map((l) => l.patient.id), state.current.id]);
  const allowed = (c: WheelchairListItem) =>
    c.ownership !== 'private' && !usedChairs.has(c.id) && !(c.patient && usedPatients.has(c.patient.id)) && !(forFirst && p0.currentChair?.id === c.id);
  const free = useWheelchairList({ statuses: ['available'], pageSize: 200 });
  const held = useWheelchairList({ statuses: ['assigned'], pageSize: 200 });
  const search = useWheelchairList({ statuses: ['available', 'assigned'], q, pageSize: 100 });
  const freeChairs = (free.data?.items ?? []).filter(allowed).map(toFlowChair);
  const heldChairs = (held.data?.items ?? []).filter(allowed).map(toFlowChair);
  const ranked = rankFreeChairs(freeChairs, target);
  // A later patient may take P0's old chair (it ends the chain): offered first.
  const oldOffer: FlowChair | null =
    !forFirst && p0.currentChair && !state.links.some((l) => isOld(l.chair))
      ? {
          id: p0.currentChair.id,
          assetCode: p0.currentChair.assetCode,
          modelName: p0.currentChair.modelName ?? '',
          seatSizeLabel: p0.currentChair.seatSizeLabel ?? '',
          where: `הכיסא הקודם של ${p0.displayName}`,
          holder: { id: p0.id, displayName: p0.displayName, departmentName: p0.departmentName, active: true },
        }
      : null;

  const onScanned = useCallback(
    (detail: WheelchairDetail) => {
      setScanning(false);
      const holder = detail.currentAssignment;
      const problem =
        detail.wheelchair.ownership === 'private'
          ? ASSIGNMENT_MESSAGES.privateChair
          : usedChairs.has(detail.wheelchair.id) || (holder && usedPatients.has(holder.patientId))
            ? ASSIGNMENT_MESSAGES.chainRepeat
            : chairAssignProblem({ lifecycle: detail.wheelchair.lifecycle, condition: detail.wheelchair.condition, hasActiveAssignment: false });
      if (problem) return setScanProblem(`${detail.wheelchair.assetCode}: ${problem}`);
      setScanProblem(null);
      setPicked({
        id: detail.wheelchair.id,
        assetCode: detail.wheelchair.assetCode,
        modelName: detail.model?.name ?? '',
        seatSizeLabel: detail.seatSize ? formatSeatSize(detail.seatSize) : '',
        where: holder ? `אצל ${holder.patientDisplayName} · מחלקת ${holder.patientDepartmentName}` : `פנוי · ${detail.location?.name ?? 'מחסן'}`,
        holder: holder ? { id: holder.patientId, displayName: holder.patientDisplayName, departmentName: holder.patientDepartmentName, active: !holder.patientLeft } : null,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.links.length],
  );

  const next = () => {
    if (!picked) {
      setTried(true);
      focusFirstError();
      return;
    }
    onPick(picked);
  };
  const searching = Boolean(q);
  const loading = !free.isFetchedAfterMount || free.isPending;

  return (
    <>
      <ModalBody className="space-y-4">
        <Question>איזה כיסא לשייך ל{state.current.displayName}?</Question>
        {target ? (
          <p className="text-sm text-navy-700" data-flow-target>
            {target.source === 'request' ? 'לפי הבקשה' : 'מתאים ל'}: {[target.modelName, target.seatSizeLabel].filter(Boolean).join(' ')}
          </p>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <SearchField label="חיפוש כיסא" placeholder="קוד כיסא, דגם או שם מטופל/ת" value={q} onChange={setQ} />
          </div>
          <button type="button" className={buttonClass('secondary', 'min-h-12 lg:hidden')} onClick={() => setScanning(true)}>
            <ScanLine aria-hidden="true" className="size-5" />
            סריקת ברקוד
          </button>
        </div>
        {scanProblem ? (
          <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200">
            {scanProblem}
          </p>
        ) : null}
        {tried && !picked ? (
          <p role="alert" data-invalid="true" tabIndex={-1} className="font-medium text-red-700">
            יש לבחור כיסא
          </p>
        ) : null}
        {picked && !freeChairs.some((c) => c.id === picked.id) && !heldChairs.some((c) => c.id === picked.id) && picked.id !== oldOffer?.id ? (
          <ChairGroup title="נסרק" chairs={[picked]} selected={picked} onSelect={setPicked} />
        ) : null}
        {loading ? (
          <LoadingState label="טוען כיסאות…" />
        ) : free.isError ? (
          <ErrorState onRetry={() => void free.refetch()} />
        ) : searching ? (
          search.isPending ? (
            <LoadingState label="מחפשים…" />
          ) : (
            <ChairGroup
              title="תוצאות החיפוש"
              chairs={(search.data?.items ?? []).filter(allowed).map(toFlowChair)}
              selected={picked}
              onSelect={setPicked}
            />
          )
        ) : (
          <>
            {oldOffer ? <ChairGroup title={`הכיסא הקודם של ${p0.displayName}`} chairs={[oldOffer]} selected={picked} onSelect={setPicked} /> : null}
            {target ? (
              <>
                {ranked.exact.length ? (
                  <ChairGroup title="מתאימים" chairs={ranked.exact} selected={picked} onSelect={setPicked} badges />
                ) : (
                  <p className="rounded-lg bg-navy-50 p-3 text-navy-800" data-flow-no-match>
                    אין כרגע כיסא פנוי שמתאים בדיוק.
                  </p>
                )}
                <ChairGroup title="אותה מידה, דגם אחר" chairs={ranked.sameSize} selected={picked} onSelect={setPicked} />
                {ranked.rest.length ? (
                  <Folded label={`שאר הכיסאות הפנויים (${ranked.rest.length})`} testId="rest">
                    <ChairGroup chairs={ranked.rest} selected={picked} onSelect={setPicked} />
                  </Folded>
                ) : null}
              </>
            ) : (
              <ChairGroup title="כיסאות פנויים" chairs={ranked.rest} selected={picked} onSelect={setPicked} />
            )}
            {heldChairs.length ? (
              <Folded label="להראות גם כיסאות שנמצאים אצל מטופלים אחרים" testId="held">
                <ChairGroup
                  chairs={[...heldChairs.filter((c) => fitsTarget(c, target)), ...heldChairs.filter((c) => !fitsTarget(c, target))]}
                  selected={picked}
                  onSelect={setPicked}
                />
              </Folded>
            ) : null}
          </>
        )}
        {forFirst && canRequest && !p0.activeRequest ? (
          <button type="button" className="inline-flex min-h-12 items-center gap-2 font-medium text-teal-800 underline underline-offset-2" onClick={onRequest}>
            <ClipboardPlus aria-hidden="true" className="size-5" />
            לא מצאת? לשלוח בקשה לכיסא
          </button>
        ) : null}
      </ModalBody>
      <Footer backLabel={backLabel} onBack={onBack}>
        <button type="button" className={buttonClass('primary', 'min-h-12')} onClick={next} data-flow-next>
          {nextLabel(picked)}
        </button>
      </Footer>
      {scanning ? <ScanChairDialog onFound={onScanned} onClose={() => setScanning(false)} /> : null}
    </>
  );
}

// ---------- Step: the chair was someone else's ----------

function BigChoice({ icon, title, text, onClick, selected, testId }: { icon: ReactNode; title: string; text: string; onClick: () => void; selected?: boolean; testId: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      data-flow-choice={testId}
      className={`flex min-h-16 w-full items-start gap-3 rounded-xl border-2 px-4 py-3 text-start ${selected ? 'border-teal-700 bg-teal-50' : 'border-navy-100 bg-white hover:border-navy-300'}`}
    >
      <span aria-hidden="true" className="mt-0.5 shrink-0 text-teal-800">
        {icon}
      </span>
      <span>
        <span className="block font-bold text-navy-950">{title}</span>
        <span className="block text-sm text-navy-700">{text}</span>
      </span>
    </button>
  );
}

function HolderStep({
  p0,
  state,
  canSwap,
  onBack,
  onAnother,
  onWait,
  onSwap,
}: {
  p0: FlowPatient;
  state: State;
  canSwap: boolean;
  onBack: () => void;
  onAnother: (holder: FlowPatient) => void;
  onWait: () => void;
  onSwap: (holder: FlowPatient) => void;
}) {
  const chair = state.links.at(-1)!.chair;
  const h = chair.holder!;
  const holder: FlowPatient = { id: h.id, displayName: h.displayName, departmentName: h.departmentName, currentChair: null };
  return (
    <>
      <ModalBody className="space-y-4">
        <Question>
          <span className="ltr-nums">{chair.assetCode}</span> נמצא אצל {h.displayName}. מה יהיה עם {h.displayName}?
        </Question>
        <div className="space-y-2">
          {h.active ? (
            <>
              <BigChoice
                testId="another"
                icon={<Accessibility className="size-6" />}
                title={`כיסא אחר ל${h.displayName} עכשיו`}
                text="בוחרים בשבילו/ה כיסא, באותה דרך."
                onClick={() => onAnother(holder)}
              />
              <BigChoice
                testId="wait"
                icon={<Clock className="size-6" />}
                title={`${h.displayName} יישאר/תישאר בלי כיסא בינתיים`}
                text='יסומן/תסומן "מחכה לכיסא".'
                onClick={onWait}
              />
              {canSwap && p0.currentChair ? (
                <BigChoice
                  testId="swap"
                  icon={<ArrowLeftRight className="size-6" />}
                  title="החלפה ביניהם"
                  text={`${h.displayName} יקבל/תקבל את ${p0.currentChair.assetCode} של ${p0.displayName}.`}
                  onClick={() => onSwap(holder)}
                />
              ) : null}
            </>
          ) : (
            <BigChoice testId="wait" icon={<Clock className="size-6" />} title="המשך" text={`${h.displayName} עזב/ה את המוסד – הכיסא עובר ל${p0.displayName}.`} onClick={onWait} />
          )}
        </div>
      </ModalBody>
      <Footer onBack={onBack} />
    </>
  );
}

// ---------- Step: the previous chair (replacement) ----------

function OldChairStep({ p0, state, onBack, onDone }: { p0: FlowPatient; state: State; onBack: () => void; onDone: (plan: OldChairPlan) => void }) {
  const old = p0.currentChair!;
  const catalogs = useCatalogs();
  const [kind, setKind] = useState<OldChairPlan['kind'] | null>(state.oldPlan?.kind ?? null);
  const [storageId, setStorageId] = useState<string | null>(state.oldPlan && state.oldPlan.kind !== 'patient' ? state.oldPlan.storageId : null);
  const [receiver, setReceiver] = useState<FlowPatient | null>(state.oldPlan?.kind === 'patient' ? state.oldPlan.patient : null);
  const [tried, setTried] = useState(false);
  const storageName = catalogs.data?.locations.find((l) => l.id === storageId)?.name ?? '';

  const next = () => {
    if (!kind || (kind !== 'patient' && !storageId) || (kind === 'patient' && !receiver)) {
      setTried(true);
      focusFirstError();
      return;
    }
    onDone(kind === 'patient' ? { kind, patient: receiver! } : { kind, storageId: storageId!, storageName });
  };
  return (
    <>
      <ModalBody className="space-y-4">
        <Question>
          מה לעשות עם <span className="ltr-nums">{old.assetCode}</span>?
        </Question>
        <p className="text-navy-700">
          הכיסא הקודם של {p0.displayName}
          {old.modelName ? ` · ${old.modelName} ${old.seatSizeLabel ?? ''}` : ''}
        </p>
        <div className="space-y-2" role="group" aria-label={`מה לעשות עם ${old.assetCode}`}>
          <BigChoice testId="storage" selected={kind === 'storage'} icon={<Warehouse className="size-6" />} title="החזרה למחסן" text="הכיסא יחזור למחסן ויהיה פנוי." onClick={() => setKind('storage')} />
          <BigChoice testId="repair" selected={kind === 'repair'} icon={<Wrench className="size-6" />} title="שליחה לתיקון" text='יסומן "בתיקון" וייפתח טופס התחזוקה.' onClick={() => setKind('repair')} />
          <BigChoice
            testId="patient"
            selected={kind === 'patient'}
            icon={<UserRound className="size-6" />}
            title="שיוך למטופל/ת אחר/ת"
            text="הכיסא יעבור למטופל/ת שאין לו/ה כיסא."
            onClick={() => setKind('patient')}
          />
        </div>
        {tried && !kind ? (
          <p role="alert" data-invalid="true" tabIndex={-1} className="font-medium text-red-700">
            יש לבחור מה לעשות עם הכיסא
          </p>
        ) : null}
        {kind === 'storage' || kind === 'repair' ? (
          <StorageChoice
            value={storageId}
            onChange={setStorageId}
            legend={kind === 'repair' ? 'באיזה מחסן הכיסא יחכה לתיקון?' : 'לאיזה מחסן הכיסא חוזר?'}
            error={tried && !storageId ? 'יש לבחור מחסן' : null}
          />
        ) : null}
        {kind === 'patient' ? <ReceiverChoice p0={p0} state={state} value={receiver} onChange={setReceiver} error={tried && !receiver} /> : null}
      </ModalBody>
      <Footer onBack={onBack}>
        <button type="button" className={buttonClass('primary', 'min-h-12')} onClick={next} data-flow-next>
          הבא: לבדוק ולשמור
        </button>
      </Footer>
    </>
  );
}

/** "שיוך למטופל/ת אחר/ת": patients without a chair – those waiting for such a chair first. */
function ReceiverChoice({ p0, state, value, onChange, error }: { p0: FlowPatient; state: State; value: FlowPatient | null; onChange: (p: FlowPatient) => void; error: boolean }) {
  const old = p0.currentChair!;
  const [q, setQ] = useState<string | undefined>(undefined);
  const patients = usePatients({ q, status: 'active' });
  const inFlow = new Set([p0.id, ...state.links.map((l) => l.patient.id), ...state.links.map((l) => l.chair.holder?.id ?? '')]);
  const oldChair = { modelName: old.modelName ?? '', seatSizeLabel: old.seatSizeLabel ?? '' };
  const candidates = (patients.data ?? []).filter((p) => !p.currentChair && !p.temporaryChair && !inFlow.has(p.id));
  const score = (p: (typeof candidates)[number]) => {
    const suits = fitsTarget(oldChair, targetFor({ fit: p.fit, activeRequest: p.activeRequest }));
    return (p.waitingSince && suits ? 0 : p.waitingSince ? 1 : suits ? 2 : 3) as number;
  };
  const sorted = [...candidates].sort((a, b) => score(a) - score(b));
  return (
    <fieldset className="space-y-2" data-flow-receivers data-invalid={error ? 'true' : undefined}>
      <legend className="mb-1 font-medium text-navy-900">למי לשייך את {old.assetCode}?</legend>
      <SearchField label="חיפוש מטופל/ת" placeholder="שם משפחה או שם פרטי" value={q} onChange={setQ} />
      {error ? <p className="font-medium text-red-700">יש לבחור מטופל/ת</p> : null}
      {patients.isPending ? (
        <LoadingState label="טוען מטופלים…" />
      ) : sorted.length === 0 ? (
        <p className="rounded-lg bg-navy-50 p-3 text-navy-800">אין מטופלים בלי כיסא.</p>
      ) : (
        <ul role="radiogroup" aria-label={`למי לשייך את ${old.assetCode}`} className="space-y-2">
          {sorted.slice(0, 50).map((p) => {
            const selected = value?.id === p.id;
            const s = score(p);
            return (
              <li key={p.id} role="none">
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChange({ id: p.id, displayName: p.displayName, departmentName: p.departmentName, currentChair: null })}
                  data-flow-receiver={p.displayName}
                  className={`flex min-h-12 w-full items-center gap-3 rounded-xl border-2 px-4 py-2 text-start ${selected ? 'border-teal-700 bg-teal-50' : 'border-navy-100 bg-white hover:border-navy-300'}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-navy-950">{p.displayName}</span>
                    <span className="block text-sm text-navy-600">מחלקת {p.departmentName}</span>
                  </span>
                  {s <= 1 ? <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-medium text-amber-950 ring-1 ring-amber-300 ring-inset">מחכה לכיסא</span> : null}
                  {s === 0 || s === 2 ? <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-sm font-medium text-teal-900 ring-1 ring-teal-300 ring-inset">מתאים</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}

// ---------- The last step: check before saving ----------

function ReviewStep({ p0, state, onBack, onSaved }: { p0: FlowPatient; state: State; onBack: () => void; onSaved: () => void }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = useChainChairs();
  const doneToast = useChainToast();
  const formUrl = useInstitutionSettings().data?.maintenanceFormUrl ?? null;
  const { rows, labels } = reviewOf(p0, state.links, state.oldPlan);
  const plan = state.oldPlan;
  // The open request is mentioned (with a mild warning when the chair differs) – never marked "התקבל".
  const activeRequest = usePatientActiveRequest(p0.id);

  const submit = async () => {
    // The maintenance form opens in the click itself (a browser blocks a late window).
    if (plan?.kind === 'repair' && formUrl) openMaintenanceForm(formUrl);
    setError(null);
    try {
      const done = await save.mutateAsync({
        links: state.links.map((l) => ({ patientId: l.patient.id, wheelchairId: l.chair.id })),
        oldChair: plan && plan.kind !== 'patient' ? { storageLocationId: plan.storageId, condition: plan.kind === 'repair' ? 'in_repair' : 'ready' } : null,
        oldChairTo: plan?.kind === 'patient' ? plan.patient.id : null,
        note,
      });
      doneToast(done);
      onSaved();
    } catch (e) {
      setError(errorText(e));
      focusFirstError();
    }
  };

  return (
    <>
      <ModalBody className="space-y-4">
        <Question>לבדוק לפני ששומרים</Question>
        <ul className="space-y-2" data-flow-review>
          {rows.map((r) => (
            <li key={r.key} className="rounded-xl border border-navy-100 bg-white p-3" data-flow-review-row={r.who}>
              <p className="font-bold text-navy-950">{r.who}</p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {r.before ? (
                  <>
                    <del className="text-navy-500" data-flow-before>
                      <span className="ltr-nums">{r.before}</span>
                    </del>
                    <span aria-hidden="true" className="text-navy-500">
                      ←
                    </span>
                    <span className="sr-only">יהיה עכשיו:</span>
                  </>
                ) : null}
                <strong className={r.afterKind === 'none' ? 'text-amber-900' : 'text-teal-800'} data-flow-after>
                  <span className="ltr-nums">{r.after}</span>
                </strong>
              </p>
            </li>
          ))}
        </ul>
        {activeRequest.data && state.links[0] ? <RequestQuestion request={activeRequest.data} chair={state.links[0].chair} /> : null}
        <NoteField label="הערה" value={note} onChange={setNote} />
        {labels.length ? (
          <div className="rounded-xl bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-200" data-flow-labels>
            <p className="font-semibold">מדבקת השם:</p>
            <ul className="list-disc ps-5">
              {labels.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <DialogAlert message={error} />
      </ModalBody>
      <Footer onBack={onBack}>
        <button type="button" className={buttonClass('primary', 'min-h-12')} disabled={save.isPending} onClick={() => void submit()} data-flow-save data-autofocus>
          <Check aria-hidden="true" className="size-5" />
          {save.isPending ? 'שומרים…' : 'כן, לשמור'}
        </button>
      </Footer>
    </>
  );
}
