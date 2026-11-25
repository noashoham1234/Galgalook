import { createPlaceSchema, type CreatePlaceInput } from '@galgalook/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, Pencil, Plus, Power, Warehouse } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { ApiError } from '../../api/http.ts';
import { useAddPlace, usePlaces, useUpdatePlace } from '../../api/patients.ts';
import { useCan, useDeniedHint } from '../../auth/useCan.ts';
import { ActionMenu } from '../../components/ActionMenu.tsx';
import { Field } from '../../components/Field.tsx';
import { Modal } from '../../components/Modal.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { ErrorState, LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';

type Kind = 'departments' | 'storage';
type Editing = { kind: Kind; id?: string; name?: string } | null;

const KIND_WORDS = {
  departments: { one: 'מחלקה', add: 'הוספת מחלקה' },
  storage: { one: 'מחסן', add: 'הוספת מחסן' },
} as const;

/** Add (no id) or rename (id) a department / storage room. */
function PlaceNameDialog({ editing, onClose }: { editing: NonNullable<Editing>; onClose: () => void }) {
  const add = useAddPlace();
  const update = useUpdatePlace();
  const toast = useToast();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreatePlaceInput>({ resolver: zodResolver(createPlaceSchema), defaultValues: { name: editing.name ?? '' } });
  const word = KIND_WORDS[editing.kind].one;

  const onSubmit = handleSubmit(async ({ name }) => {
    try {
      if (editing.id) await update.mutateAsync({ kind: editing.kind, id: editing.id, input: { name } });
      else await add.mutateAsync({ kind: editing.kind, input: { name } });
      toast.show(editing.id ? `השם עודכן ל"${name}"` : `${word} "${name}" נוספ${editing.kind === 'departments' ? 'ה' : ''}`, 'success');
      onClose();
    } catch (error) {
      setError('name', { message: error instanceof ApiError ? error.message : 'השמירה נכשלה. נסו שוב.' });
    }
  });

  return (
    <Modal open onClose={onClose} title={editing.id ? `שינוי שם: ${editing.name}` : KIND_WORDS[editing.kind].add}>
      <form onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
        <Field label={`שם ה${word}`} required error={errors.name?.message}>
          {(p) => <input {...p} {...register('name')} className={inputClass} autoComplete="off" data-autofocus />}
        </Field>
        {editing.kind === 'departments' && !editing.id ? (
          <p className="text-sm text-navy-600">כל מחלקה היא גם מיקום: כיסאות של מטופלי המחלקה יוצגו במיקום הזה.</p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary')} disabled={isSubmitting}>
            {isSubmitting ? 'שומרים…' : 'שמירה'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Section({
  title,
  icon,
  addLabel,
  onAdd,
  children,
}: {
  title: string;
  icon: ReactNode;
  addLabel: string;
  onAdd: (() => void) | null;
  children: ReactNode;
}) {
  return (
    <section className={cardClass} aria-labelledby={`${title}-title`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-100 px-4 py-3">
        <h2 id={`${title}-title`} className="flex items-center gap-2 text-lg font-bold text-navy-950">
          {icon}
          {title}
        </h2>
        {onAdd ? (
          <button type="button" className={buttonClass('secondary')} onClick={onAdd}>
            <Plus aria-hidden="true" className="size-5" />
            {addLabel}
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function LocationsPage() {
  const places = usePlaces();
  const canEdit = useCan('catalogs.edit');
  const deniedHint = useDeniedHint();
  const update = useUpdatePlace();
  const toast = useToast();
  const [editing, setEditing] = useState<Editing>(null);

  const setActive = async (kind: Kind, id: string, name: string, active: boolean) => {
    try {
      await update.mutateAsync({ kind, id, input: { active } });
      toast.show(active ? `"${name}" הופעל/ה מחדש` : `"${name}" הושבת/ה`, 'success');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : 'הפעולה נכשלה. נסו שוב.', 'error');
    }
  };

  const actions = (kind: Kind, id: string, name: string, active: boolean) =>
    canEdit ? (
      <ActionMenu
        label={`פעולות עבור ${name}`}
        items={[
          { label: 'שינוי שם', icon: Pencil, onSelect: () => setEditing({ kind, id, name }) },
          active
            ? { label: 'השבתה', icon: Power, danger: true, onSelect: () => void setActive(kind, id, name, false) }
            : { label: 'הפעלה מחדש', icon: Power, onSelect: () => void setActive(kind, id, name, true) },
        ]}
      />
    ) : null;

  const status = (active: boolean) =>
    active ? null : <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-sm text-slate-700 ring-1 ring-slate-200 ring-inset">מושבת/ת</span>;

  return (
    <>
      <PageHeader
        title="מחלקות ומיקומים"
        description="כל מחלקה היא גם מיקום. כיסא משויך נמצא במחלקה של המטופל/ת; כיסא לא משויך נמצא במחסן."
      />
      {!canEdit ? <p className="mb-4 text-sm text-navy-600">{deniedHint}</p> : null}
      {places.isPending ? (
        <LoadingState />
      ) : places.isError ? (
        <ErrorState onRetry={() => void places.refetch()} />
      ) : (
        <div className="space-y-6">
          <Section
            title="מחלקות"
            icon={<Building2 aria-hidden="true" className="size-5 text-teal-700" />}
            addLabel="הוספת מחלקה"
            onAdd={canEdit ? () => setEditing({ kind: 'departments' }) : null}
          >
            <ul className="divide-y divide-navy-100">
              {places.data.departments.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-950">
                      {d.name} {status(d.active)}
                    </p>
                    <p className="text-sm text-navy-700">
                      {d.activePatients} מטופלים פעילים ·{' '}
                      <Link to={`/wheelchairs?location=${d.locationId}`} className="underline underline-offset-2 hover:text-teal-700">
                        {d.chairs} כיסאות משויכים
                      </Link>
                    </p>
                  </div>
                  {actions('departments', d.id, d.name, d.active)}
                </li>
              ))}
            </ul>
          </Section>

          <Section
            title="מחסנים"
            icon={<Warehouse aria-hidden="true" className="size-5 text-teal-700" />}
            addLabel="הוספת מחסן"
            onAdd={canEdit ? () => setEditing({ kind: 'storage' }) : null}
          >
            <ul className="divide-y divide-navy-100">
              {places.data.storageRooms.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-950">
                      {s.name} {status(s.active)}
                    </p>
                    <p className="text-sm text-navy-700">
                      <Link to={`/wheelchairs?location=${s.id}`} className="underline underline-offset-2 hover:text-teal-700">
                        {s.chairs} כיסאות במחסן
                      </Link>
                    </p>
                  </div>
                  {actions('storage', s.id, s.name, s.active)}
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}
      {editing ? <PlaceNameDialog editing={editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
