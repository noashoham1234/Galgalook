import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { ASSIGNMENT_MESSAGES, formatSeatSize, type PatientListItem, type WheelchairStatus } from '@galgalook/shared';
import { Accessibility, ArrowLeftRight, GripVertical, PackageOpen, Search, Shuffle, Warehouse } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useCatalogs, useWheelchairList } from '../../api/hooks.ts';
import { usePatients } from '../../api/patients.ts';
import { useCan } from '../../auth/useCan.ts';
import { ActionMenu, type ActionMenuItem } from '../../components/ActionMenu.tsx';
import { ScrollArea } from '../../components/Modal.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { PlaceDot } from '../../components/PlaceColor.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { useToast } from '../../components/toast-context.ts';
import { cardClass, inputClass } from '../../components/ui.ts';
import { useIsPhone } from '../../lib/device.ts';
import { AssignDialog, ReplaceDialog, ReturnDialog, TransferDialog } from './AssignmentDialogs.tsx';
import { LeftTag } from './history.tsx';
import type { PickedPatient } from './Pickers.tsx';

/** A chair on the board: free (in a storage room) or with a patient (`from`). */
interface BoardChair {
  id: string;
  assetCode: string;
  modelName: string;
  seatSizeLabel: string;
  status: WheelchairStatus;
  /** Free chairs: their storage room. */
  locationName: string | null;
  from: { id: string; displayName: string; active: boolean } | null;
}

type DropTarget = { kind: 'patient'; patient: PatientListItem; label: string } | { kind: 'storage'; label: string };

const toPicked = (p: PatientListItem): PickedPatient => ({
  id: p.id,
  displayName: p.displayName,
  departmentName: p.departmentName,
  currentChair: p.currentChair ? { id: p.currentChair.id, assetCode: p.currentChair.assetCode } : null,
});

/** Hebrew texts for screen readers while dragging with the keyboard (dnd-kit). */
const announcements: Announcements = {
  onDragStart: ({ active }) => `הכיסא ${(active.data.current as BoardChair).assetCode} הורם.`,
  onDragOver: ({ over }) => (over ? `מעל ${(over.data.current as DropTarget).label}.` : 'לא מעל יעד.'),
  onDragEnd: ({ over }) => (over ? `הכיסא שוחרר מעל ${(over.data.current as DropTarget).label}. נפתח חלון אישור.` : 'הכיסא שוחרר, לא נעשה דבר.'),
  onDragCancel: () => 'הגרירה בוטלה. לא נעשה דבר.',
};

/** A chair card. Draggable on a computer for users who may assign. */
function ChairChip({ chair, draggable }: { chair: BoardChair; draggable: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `chair:${chair.id}`, data: chair, disabled: !draggable });
  return (
    <div
      ref={setNodeRef}
      {...(draggable ? { ...attributes, ...listeners, 'aria-roledescription': 'כיסא לגרירה' } : {})}
      data-chair-chip={chair.assetCode}
      className={`flex min-h-12 items-center gap-2 rounded-lg border border-navy-200 bg-white px-2 py-1.5 ${
        draggable ? 'cursor-grab touch-none hover:border-teal-600 focus-visible:outline-2 focus-visible:outline-teal-600' : ''
      } ${isDragging ? 'opacity-40' : ''}`}
    >
      {draggable ? <GripVertical aria-hidden="true" className="size-5 shrink-0 text-navy-400" /> : null}
      <ChairText chair={chair} />
    </div>
  );
}

function ChairText({ chair }: { chair: BoardChair }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-x-2 font-semibold text-navy-950">
        <span className="ltr-nums">{chair.assetCode}</span>
        {chair.status === 'in_repair' ? <StatusBadge status="in_repair" /> : null}
      </span>
      <span className="block text-sm text-navy-700">
        <span className="whitespace-nowrap">{chair.modelName}</span> · <span className="ltr-nums whitespace-nowrap">{chair.seatSizeLabel}</span>
        {chair.locationName ? <> · {chair.locationName}</> : null}
      </span>
    </span>
  );
}

function PatientCard({
  patient,
  color,
  dragEnabled,
  dragging,
  actions,
}: {
  patient: PatientListItem;
  color: string | undefined;
  dragEnabled: boolean;
  dragging: boolean;
  actions: ReactNode;
}) {
  const label = `${patient.displayName}${patient.currentChair ? ` (יש כיסא ${patient.currentChair.assetCode})` : ''}`;
  // A patient who left cannot receive a chair: not a drop target.
  const { setNodeRef, isOver } = useDroppable({
    id: `patient:${patient.id}`,
    data: { kind: 'patient', patient, label } satisfies DropTarget,
    disabled: !dragEnabled || !patient.active,
  });
  const chair: BoardChair | null = patient.currentChair
    ? {
        ...patient.currentChair,
        locationName: null,
        from: { id: patient.id, displayName: patient.displayName, active: patient.active },
      }
    : null;
  const target = dragging && dragEnabled && patient.active;
  return (
    <li
      ref={setNodeRef}
      data-patient-card={patient.displayName}
      className={`${cardClass} flex flex-col gap-2 p-3 transition-colors ${isOver ? 'bg-teal-50 ring-2 ring-teal-600' : target ? 'ring-1 ring-teal-200' : ''}`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-950">
            <Link to={`/patients/${patient.id}`} className="hover:text-teal-700 hover:underline">
              {patient.displayName}
            </Link>
            {patient.active ? null : <LeftTag />}
          </p>
          <p className="flex items-center gap-1.5 text-sm text-navy-600">
            {color ? <PlaceDot color={color} /> : null}
            מחלקת {patient.departmentName}
          </p>
        </div>
        {actions}
      </div>
      {chair ? (
        <ChairChip chair={chair} draggable={dragEnabled} />
      ) : (
        <p className={`rounded-lg border border-dashed px-3 py-2 text-center text-sm ${target ? 'border-teal-400 text-teal-800' : 'border-navy-200 text-navy-500'}`}>
          {target ? 'שחררו כאן כדי לשייך' : 'ללא כיסא'}
        </p>
      )}
    </li>
  );
}

/** "מחסנים": drop an assigned chair here to return it (the normal return dialog). */
function StorageDropZone({ dragging }: { dragging: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'storage', data: { kind: 'storage', label: 'מחסנים' } satisfies DropTarget });
  return (
    <div
      ref={setNodeRef}
      data-storage-drop
      className={`flex min-h-20 items-center justify-center gap-2 rounded-xl border-2 border-dashed p-3 text-center font-medium transition-colors ${
        isOver ? 'border-teal-600 bg-teal-50 text-teal-900' : dragging ? 'border-teal-300 text-navy-800' : 'border-navy-200 text-navy-600'
      }`}
    >
      <Warehouse aria-hidden="true" className="size-6 shrink-0" />
      מחסנים – גררו לכאן כיסא של מטופל/ת כדי להחזיר אותו
    </div>
  );
}

/**
 * "לוח שיוכים" (4c). Computer: drag a chair onto a patient (assign / move between
 * patients / replacement) or onto "מחסנים" (return); a dialog always asks first,
 * nothing is saved by the drop itself. Every action is also in the ⋮ menu of a
 * patient (keyboard and phone). Users without assignments.manage see the board
 * read-only, with no dragging and no menu.
 */
export function BoardPage() {
  const canManage = useCan('assignments.manage');
  const phone = useIsPhone();
  const dragEnabled = canManage && !phone;
  const catalogs = useCatalogs();
  const toast = useToast();
  const [patientQ, setPatientQ] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [chairQ, setChairQ] = useState('');
  const [modelId, setModelId] = useState('');
  const [seatSizeId, setSeatSizeId] = useState('');
  const [open, setOpen] = useState<ReactNode>(null);
  const [dragging, setDragging] = useState<BoardChair | null>(null);
  const ids = { patientQ: useId(), department: useId(), chairQ: useId(), model: useId(), size: useId() };
  const close = () => setOpen(null);

  // Patients in the institution, plus those who left while they still have a chair (to bring it back).
  const patients = usePatients({ q: patientQ.trim() || undefined, departmentId: departmentId || undefined, status: 'all' });
  const shownPatients = (patients.data ?? []).filter((p) => p.active || p.currentChair);
  const chairs = useWheelchairList({
    statuses: ['available'],
    q: chairQ.trim() || undefined,
    modelId: modelId || undefined,
    seatSizeIds: seatSizeId ? [seatSizeId] : undefined,
    pageSize: 100,
  });
  const colorOf = (departmentId: string) => catalogs.data?.locations.find((l) => l.departmentId === departmentId)?.color;

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));

  const onDragStart = (event: DragStartEvent) => setDragging(event.active.data.current as BoardChair);
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    const chair = active.data.current as BoardChair;
    const target = over?.data.current as DropTarget | undefined;
    if (!target) return;
    const picked = { id: chair.id, assetCode: chair.assetCode, modelName: chair.modelName, seatSizeLabel: chair.seatSizeLabel, locationName: chair.locationName };
    if (target.kind === 'storage') {
      // A free chair is already in storage: nothing to do.
      if (chair.from) setOpen(<ReturnDialog chair={chair} patientDisplayName={chair.from.displayName} onClose={close} />);
      return;
    }
    const to = target.patient;
    if (chair.from?.id === to.id) return;
    if (!chair.from) {
      // A free chair onto a patient: assign, or a replacement when the patient has a chair.
      setOpen(
        to.currentChair ? (
          <ReplaceDialog patient={toPicked(to)} oldChair={to.currentChair} initialNewChair={picked} onClose={close} />
        ) : (
          <AssignDialog chair={picked} patient={toPicked(to)} onClose={close} />
        ),
      );
      return;
    }
    // A chair of one patient onto another: moving it (the server refuses a chair in repair too).
    if (chair.status === 'in_repair') {
      toast.show(ASSIGNMENT_MESSAGES.chairInRepair, 'error');
      return;
    }
    setOpen(<TransferDialog chair={chair} from={chair.from} to={toPicked(to)} onClose={close} />);
  };

  const actionsFor = (p: PatientListItem): ReactNode => {
    if (!canManage) return null;
    const items: ActionMenuItem[] = [];
    const chair = p.currentChair;
    if (!chair) {
      if (p.active) items.push({ label: 'שיוך כיסא', icon: Accessibility, onSelect: () => setOpen(<AssignDialog patient={toPicked(p)} onClose={close} />) });
    } else {
      items.push({
        label: 'החזרה למחסן',
        icon: PackageOpen,
        onSelect: () => setOpen(<ReturnDialog chair={chair} patientDisplayName={p.displayName} onClose={close} />),
      });
      if (p.active)
        items.push({
          label: 'החלפת כיסא',
          icon: ArrowLeftRight,
          onSelect: () => setOpen(<ReplaceDialog patient={toPicked(p)} oldChair={chair} onClose={close} />),
        });
      items.push({
        label: 'העברת הכיסא למטופל/ת אחר/ת',
        icon: Shuffle,
        disabledReason: chair.status === 'in_repair' ? ASSIGNMENT_MESSAGES.chairInRepair : undefined,
        onSelect: () =>
          setOpen(<TransferDialog chair={chair} from={{ id: p.id, displayName: p.displayName }} onClose={close} />),
      });
    }
    return items.length ? <ActionMenu label={`פעולות עבור ${p.displayName}`} items={items} /> : null;
  };

  const select = (id: string, label: string, value: string, onChange: (v: string) => void, options: Array<[string, string]>, all: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium text-navy-900">
        {label}
      </label>
      <select id={id} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{all}</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
  const search = (id: string, label: string, placeholder: string, value: string, onChange: (v: string) => void) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium text-navy-900">
        {label}
      </label>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-navy-400" />
        <input id={id} type="search" className={`${inputClass} ps-10`} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  );

  const patientsSection = (
    <section aria-labelledby="board-patients" className="space-y-3">
      <h2 id="board-patients" className="text-xl font-bold text-navy-950">
        מטופלים
      </h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {search(ids.patientQ, 'חיפוש מטופל/ת', 'שם משפחה או שם פרטי', patientQ, setPatientQ)}
        {select(ids.department, 'מחלקה', departmentId, setDepartmentId, (catalogs.data?.departments ?? []).map((d) => [d.id, d.name]), 'כל המחלקות')}
      </div>
      {patients.isPending ? (
        <LoadingState label="טוען מטופלים…" />
      ) : patients.isError ? (
        <ErrorState onRetry={() => void patients.refetch()} />
      ) : shownPatients.length === 0 ? (
        <EmptyState title="לא נמצאו מטופלים" description="נסו לשנות את החיפוש או את המחלקה." />
      ) : (
        <ul aria-label="מטופלים" className="grid gap-3 sm:grid-cols-2">
          {shownPatients.map((p) => (
            <PatientCard key={p.id} patient={p} color={colorOf(p.departmentId)} dragEnabled={dragEnabled} dragging={Boolean(dragging)} actions={actionsFor(p)} />
          ))}
        </ul>
      )}
    </section>
  );

  const chairsSection = (
    <section aria-labelledby="board-chairs" className="space-y-3">
      <h2 id="board-chairs" className="text-xl font-bold text-navy-950">
        כיסאות פנויים
      </h2>
      {dragEnabled ? <StorageDropZone dragging={Boolean(dragging?.from)} /> : null}
      {search(ids.chairQ, 'חיפוש כיסא', 'קוד כיסא או דגם', chairQ, setChairQ)}
      <div className="grid grid-cols-2 gap-2">
        {select(ids.model, 'דגם', modelId, setModelId, (catalogs.data?.models ?? []).map((m) => [m.id, m.name]), 'כל הדגמים')}
        {select(ids.size, 'מידה', seatSizeId, setSeatSizeId, (catalogs.data?.seatSizes ?? []).map((s) => [s.id, formatSeatSize(s)]), 'כל המידות')}
      </div>
      {chairs.isPending ? (
        <LoadingState label="טוען כיסאות…" />
      ) : chairs.isError ? (
        <ErrorState onRetry={() => void chairs.refetch()} />
      ) : chairs.data.items.length === 0 ? (
        <EmptyState title="אין כיסאות פנויים מתאימים" />
      ) : (
        <ul aria-label="כיסאות פנויים" className="space-y-2">
          {chairs.data.items.map((c) => (
            <li key={c.id}>
              <ChairChip
                draggable={dragEnabled}
                chair={{ id: c.id, assetCode: c.assetCode, modelName: c.modelName, seatSizeLabel: c.seatSizeLabel, status: c.status, locationName: c.location?.name ?? null, from: null }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <>
      <PageHeader
        title="לוח שיוכים"
        description={
          dragEnabled
            ? 'גוררים כיסא אל מטופל/ת כדי לשייך או להעביר, או אל "מחסנים" כדי להחזיר. לפני כל שמירה נפתח חלון אישור. כל הפעולות זמינות גם בתפריט הפעולות (⋮) של כל מטופל/ת.'
            : canManage
              ? 'לכל מטופל/ת יש תפריט פעולות (⋮): שיוך, החזרה, החלפה והעברה.'
              : 'המטופלים והכיסאות שלהם, והכיסאות הפנויים.'
        }
      />
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        // Scroll only when the pointer is really at the edge (8% of the window, not 20%): dropping on a
        // card near the bottom must not move the card away from under the pointer.
        autoScroll={{ threshold: { x: 0.08, y: 0.08 } }}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable: 'כדי להרים כיסא לחצו רווח. הזיזו אותו עם מקשי החצים ושחררו ברווח. Escape מבטל. אפשר גם להשתמש בתפריט הפעולות של המטופל/ת.',
          },
        }}
      >
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">{patientsSection}</div>
          <ScrollArea className="lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start">{chairsSection}</ScrollArea>
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging ? (
            <div className="flex min-h-12 items-center gap-2 rounded-lg border-2 border-teal-600 bg-white px-2 py-1.5 shadow-xl">
              <GripVertical aria-hidden="true" className="size-5 shrink-0 text-navy-400" />
              <ChairText chair={dragging} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      {open}
    </>
  );
}
