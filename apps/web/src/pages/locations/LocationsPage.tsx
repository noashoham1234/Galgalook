import { zodResolver } from '@hookform/resolvers/zod';
import { createPlaceSchema, defaultPlaceColor, placeTextColor, type CreatePlaceInput, type ModelCount } from '@galgalook/shared';
import { Building2, ChevronLeft, Pencil, Plus, Power, Warehouse } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { ApiError } from '../../api/http.ts';
import { useAddPlace, usePlaces, useUpdatePlace } from '../../api/patients.ts';
import { useCan } from '../../auth/useCan.ts';
import { ActionMenu } from '../../components/ActionMenu.tsx';
import { Field } from '../../components/Field.tsx';
import { Modal, ModalBody, ModalFooter, modalFormClass } from '../../components/Modal.tsx';
import { PlaceColorPicker } from '../../components/PlaceColor.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { MyDepartmentsToggle } from '../../components/MyDepartmentsToggle.tsx';
import { useMyDepartments } from '../../lib/myDepartments.ts';
import { ErrorState, LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { useFocusFirstError } from '../../lib/focusError.ts';

type Kind = 'departments' | 'storage';
type Editing = { kind: Kind; id?: string; name?: string; floor?: string | null; color?: string } | null;

const KIND_WORDS = {
  departments: { one: 'מחלקה', add: 'הוספת מחלקה' },
  storage: { one: 'מחסן', add: 'הוספת מחסן' },
} as const;

/** Add (no id) or edit (id) a department / storage room: name, floor and color. */
function PlaceDialog({ editing, usedColors, onClose }: { editing: NonNullable<Editing>; usedColors: string[]; onClose: () => void }) {
  const colorKind = editing.kind === 'departments' ? 'department' : 'storage';
  const [color, setColor] = useState(editing.color ?? defaultPlaceColor(colorKind, usedColors));
  const add = useAddPlace();
  const update = useUpdatePlace();
  const toast = useToast();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm<CreatePlaceInput>({
    shouldFocusError: false,
    resolver: zodResolver(createPlaceSchema),
    defaultValues: { name: editing.name ?? '', floor: editing.floor ?? '' },
  });
  const word = KIND_WORDS[editing.kind].one;

  useFocusFirstError(submitCount);

  const onSubmit = handleSubmit(async (values) => {
    const input = { name: values.name, floor: values.floor ?? null, color };
    try {
      if (editing.id) await update.mutateAsync({ kind: editing.kind, id: editing.id, input });
      else await add.mutateAsync({ kind: editing.kind, input });
      toast.show(editing.id ? `"${values.name}" נשמר/ה` : `${word} "${values.name}" נוספ${editing.kind === 'departments' ? 'ה' : ''}`, 'success');
      onClose();
    } catch (error) {
      setError('name', { message: error instanceof ApiError ? error.message : 'השמירה נכשלה. נסו שוב.' });
    }
  });

  return (
    <Modal open onClose={onClose} title={editing.id ? `עריכת ${editing.name}` : KIND_WORDS[editing.kind].add}>
      <form onSubmit={onSubmit} noValidate className={modalFormClass}>
        <ModalBody className="space-y-4 pt-2">
        <Field label={`שם ה${word}`} required error={errors.name?.message}>
          {(p) => <input {...p} {...register('name')} className={inputClass} autoComplete="off" data-autofocus />}
        </Field>
        <Field label="קומה" hint='רשות. למשל "2", "קרקע" או "מינוס 1".' error={errors.floor?.message}>
          {(p) => <input {...p} {...register('floor')} className={inputClass} autoComplete="off" />}
        </Field>
        <PlaceColorPicker kind={colorKind} value={color} onChange={setColor} />
        {editing.kind === 'departments' && !editing.id ? (
          <p className="text-sm text-navy-600">כל מחלקה היא גם מיקום: כיסאות של מטופלי המחלקה יוצגו במיקום הזה.</p>
        ) : null}
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary')} disabled={isSubmitting}>
            {isSubmitting ? 'שומרים…' : 'שמירה'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

/** Counts per model; each row opens the chair list filtered to this place and model. */
function ModelBreakdown({ locationId, byModel }: { locationId: string; byModel: ModelCount[] }) {
  if (byModel.length === 0) return null;
  return (
    <ul aria-label="לפי דגם" className="mt-3 divide-y divide-navy-50 border-t border-navy-100">
      {byModel.map((m) => (
        <li key={m.modelId}>
          <Link
            to={`/wheelchairs?location=${locationId}&model=${m.modelId}`}
            className="relative z-10 flex min-h-10 items-center gap-2 py-1.5 text-navy-800 hover:text-teal-800"
          >
            <span className="flex-1">{m.modelName}</span>
            <span className="font-semibold tabular-nums">{m.chairs}</span>
            <ChevronLeft aria-hidden="true" className="size-4 text-navy-400" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function PlaceCard({
  name,
  floor,
  color,
  active,
  facts,
  chairs,
  locationId,
  byModel,
  actions,
  href,
}: {
  /** The place page (the whole card opens it; the links and the menu inside keep working). */
  href: string;
  name: string;
  floor: string | null;
  color: string;
  active: boolean;
  facts?: string;
  chairs: string;
  locationId: string;
  byModel: ModelCount[];
  actions: ReactNode;
}) {
  return (
    <li className={`${cardClass} relative flex flex-col overflow-hidden hover:shadow-md ${active ? '' : 'opacity-75'}`} data-place-color={color}>
      {/* Colored top strip: the text color is chosen for contrast (white or dark). */}
      <div className="flex items-start gap-2 px-4 py-3" style={{ backgroundColor: color, color: placeTextColor(color) }}>
        <div className="min-w-0 flex-1">
          <h3 className="text-xl font-bold">
            {/* Stretched link: covers the whole card. */}
            <Link to={href} className="after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:ring-4 focus-visible:after:ring-teal-600">
              {name}
            </Link>
          </h3>
          {floor ? <p>קומה {floor}</p> : null}
        </div>
        {actions ? <div className="relative z-10 rounded-lg bg-white/90 text-navy-900">{actions}</div> : null}
      </div>
      {active ? null : (
        <span className="mx-4 mt-3 inline-block self-start rounded-full bg-slate-100 px-2.5 py-0.5 text-sm text-slate-700 ring-1 ring-slate-200 ring-inset">
          מושבת/ת
        </span>
      )}
      <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 px-4 text-navy-800">
        {facts ? <span>{facts}</span> : null}
        <Link to={`/wheelchairs?location=${locationId}`} className="relative z-10 font-semibold underline underline-offset-2 hover:text-teal-700">
          {chairs}
        </Link>
      </p>
      <div className="px-4 pb-4">
        <ModelBreakdown locationId={locationId} byModel={byModel} />
      </div>
    </li>
  );
}

const chairsLabel = (n: number) => (n === 1 ? 'כיסא אחד' : `${n} כיסאות`);
const patientsLabel = (n: number) => (n === 1 ? 'מטופל/ת אחד/ת' : `${n} מטופלים`);

export function LocationsPage() {
  const places = usePlaces();
  const canEdit = useCan('catalogs.edit');
  const update = useUpdatePlace();
  const toast = useToast();
  const [editing, setEditing] = useState<Editing>(null);
  const myDepartments = useMyDepartments('locations');

  const setActive = async (kind: Kind, id: string, name: string, active: boolean) => {
    try {
      await update.mutateAsync({ kind, id, input: { active } });
      toast.show(active ? `"${name}" הופעל/ה מחדש` : `"${name}" הושבת/ה`, 'success');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : 'הפעולה נכשלה. נסו שוב.', 'error');
    }
  };

  const actions = (kind: Kind, place: { id: string; name: string; floor: string | null; color: string; active: boolean }) =>
    canEdit ? (
      <ActionMenu
        label={`פעולות עבור ${place.name}`}
        items={[
          { label: 'עריכת שם, קומה וצבע', icon: Pencil, onSelect: () => setEditing({ kind, ...place }) },
          place.active
            ? { label: 'השבתה', icon: Power, danger: true, onSelect: () => void setActive(kind, place.id, place.name, false) }
            : { label: 'הפעלה מחדש', icon: Power, onSelect: () => void setActive(kind, place.id, place.name, true) },
        ]}
      />
    ) : null;

  const grid = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4';
  const heading = (title: string, icon: ReactNode, kind: Kind) => (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 id={`${kind}-title`} className="flex items-center gap-2 text-xl font-bold text-navy-950">
        {icon}
        {title}
      </h2>
      {canEdit ? (
        <button type="button" className={buttonClass('secondary')} onClick={() => setEditing({ kind })}>
          <Plus aria-hidden="true" className="size-5" />
          {KIND_WORDS[kind].add}
        </button>
      ) : null}
    </div>
  );

  return (
    <>
      <PageHeader
        title="מחלקות ומיקומים"
        description="כל מחלקה היא גם מיקום. כיסא משויך נמצא במחלקה של המטופל/ת; כיסא לא משויך נמצא במחסן."
      />
      {places.isPending ? (
        <LoadingState />
      ) : places.isError ? (
        <ErrorState onRetry={() => void places.refetch()} />
      ) : (
        <div className="space-y-8">
          <section aria-labelledby="departments-title">
            {heading('מחלקות', <Building2 aria-hidden="true" className="size-6 text-teal-700" />, 'departments')}
            {myDepartments.available ? (
              <div className="mb-3">
                <MyDepartmentsToggle state={myDepartments} />
              </div>
            ) : null}
            <ul className={grid}>
              {places.data.departments.filter((d) => !myDepartments.departmentIds || myDepartments.departmentIds.includes(d.id)).map((d) => (
                <PlaceCard
                  key={d.id}
                  href={`/locations/department/${d.id}`}
                  name={d.name}
                  floor={d.floor}
                  color={d.color}
                  active={d.active}
                  facts={patientsLabel(d.activePatients)}
                  chairs={chairsLabel(d.chairs)}
                  locationId={d.locationId}
                  byModel={d.byModel}
                  actions={actions('departments', d)}
                />
              ))}
            </ul>
          </section>

          <section aria-labelledby="storage-title">
            {heading('מחסנים', <Warehouse aria-hidden="true" className="size-6 text-teal-700" />, 'storage')}
            <ul className={grid}>
              {places.data.storageRooms.map((s) => (
                <PlaceCard
                  key={s.id}
                  href={`/locations/storage/${s.id}`}
                  name={s.name}
                  floor={s.floor}
                  color={s.color}
                  active={s.active}
                  chairs={chairsLabel(s.chairs)}
                  locationId={s.id}
                  byModel={s.byModel}
                  actions={actions('storage', s)}
                />
              ))}
            </ul>
          </section>
        </div>
      )}
      {editing ? (
        <PlaceDialog
          editing={editing}
          usedColors={(editing.kind === 'departments' ? places.data?.departments : places.data?.storageRooms)?.map((p) => p.color) ?? []}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}
