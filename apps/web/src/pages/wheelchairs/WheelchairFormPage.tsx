import { zodResolver } from '@hookform/resolvers/zod';
import {
  assignedWheelchairFormSchema,
  formatSeatSize,
  wheelchairFormSchema,
  type Wheelchair,
  type WheelchairFormInput,
  type WheelchairFormValues,
} from '@galgalook/shared';
import { Save } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router';
import { ApiError } from '../../api/http.ts';
import { useCatalogs, useSaveWheelchair, useWheelchair } from '../../api/hooks.ts';
import type { AssignmentView, Catalogs } from '../../api/types.ts';
import { DemoNotice } from '../../components/DemoBadge.tsx';
import { Field } from '../../components/Field.tsx';
import { ConfirmDialog } from '../../components/Modal.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { ErrorState, LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { useFocusFirstError } from '../../lib/focusError.ts';
import { todayIsoDate } from '../../lib/format.ts';
import { PatientPicker, type PickedPatient } from '../assignments/Pickers.tsx';
import { AppSelect } from '../../components/AppSelect.tsx';
import { RequestChoice } from '../additions/RequestChoice.tsx';

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className={`${cardClass} p-4 sm:p-6`}>
      <legend className="sr-only">{title}</legend>
      <h2 aria-hidden="true" className="mb-4 text-lg font-bold text-navy-950">
        {title}
      </h2>
      <div className="grid gap-5 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function toFormInput(w: Wheelchair): WheelchairFormInput {
  return {
    modelId: w.modelId,
    seatSizeId: w.seatSizeId,
    condition: w.condition,
    storageLocationId: w.storageLocationId ?? '',
    manufacturer: w.manufacturer ?? '',
    serialNumber: w.serialNumber ?? '',
    acquisitionDate: w.acquisitionDate ?? '',
    footrestType: w.footrestType ?? '',
    armrestType: w.armrestType ?? '',
    notes: w.notes ?? '',
    ownership: w.ownership,
    ownerPatientId: w.ownerPatientId ?? '',
  };
}

/** A new chair: the acquisition date is today by default (any date may be chosen). */
const newChairDefaults = (): WheelchairFormInput => ({
  modelId: '',
  seatSizeId: '',
  condition: 'ready',
  storageLocationId: '',
  manufacturer: '',
  serialNumber: '',
  acquisitionDate: todayIsoDate(),
  footrestType: '',
  armrestType: '',
  notes: '',
  ownership: 'institution',
  ownerPatientId: '',
});

function WheelchairForm({
  catalogs,
  initial,
  wheelchairId,
  assetCode,
  assignment,
  hideOwnership = false,
}: {
  catalogs: Catalogs;
  initial: WheelchairFormInput;
  wheelchairId?: string;
  assetCode?: string;
  /** The active assignment of an existing chair: its location is then the patient's department. */
  assignment: AssignmentView | null;
  /** "הוספת כיסאות" → "פרטי" (2026-12-08): the choice "של מי הכיסא" was made outside the form. */
  hideOwnership?: boolean;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const save = useSaveWheelchair(wheelchairId);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const cancelTarget = wheelchairId ? `/wheelchairs/${wheelchairId}` : '/wheelchairs';

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting, submitCount },
  } = useForm<WheelchairFormInput, unknown, WheelchairFormValues>({
    // An assigned chair has no storage room; every other chair must have one.
    shouldFocusError: false,
    resolver: zodResolver(assignment ? assignedWheelchairFormSchema : wheelchairFormSchema),
    defaultValues: initial,
  });
  const storageRooms = catalogs.locations.filter((l) => l.type === 'storage' && l.active);
  const ownership = watch('ownership') ?? 'institution';
  // A new private chair goes straight to its owner (4R-e).
  const [owner, setOwner] = useState<PickedPatient | null>(null);
  const newPrivate = !wheelchairId && ownership === 'private';
  // A new institution chair may answer a waiting request of its model + size (2026-12-17).
  const [requestIds, setRequestIds] = useState<string[]>([]);
  const asksRequest = !wheelchairId && ownership === 'institution';

  useFocusFirstError(submitCount);

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await save.mutateAsync(asksRequest ? { ...values, requestId: requestIds[0] ?? null } : values);
      toast.show(wheelchairId ? 'נשמר.' : `${saved.assetCode} נוסף.`, 'success');
      navigate(`/wheelchairs/${saved.id}`);
    } catch (error) {
      // Field problems found by the server are shown next to the fields, like the browser's own checks.
      const fieldErrors = error instanceof ApiError ? error.fieldErrors : [];
      for (const e of fieldErrors) setError(e.path as keyof WheelchairFormInput, { message: e.message });
      if (fieldErrors.length === 0) toast.show(error instanceof ApiError ? error.message : 'השמירה נכשלה. נסו שוב.', 'error');
    }
  });

  const errorCount = Object.keys(errors).length;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {submitCount > 0 && errorCount > 0 ? (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
          <p className="font-semibold">לא ניתן לשמור: יש {errorCount === 1 ? 'שדה אחד' : `${errorCount} שדות`} שדורשים תיקון.</p>
          <p className="text-sm">השדות מסומנים באדום למטה.</p>
        </div>
      ) : null}

      <FormSection title="פרטי הכיסא">
        <Field label="קוד כיסא" hint={assetCode ? 'קוד הכיסא קבוע ואינו ניתן לשינוי.' : 'קוד הכיסא ייווצר אוטומטית בשמירה.'}>
          {(p) => <input {...p} className={inputClass} value={assetCode ?? 'ייווצר אוטומטית'} disabled readOnly />}
        </Field>
        <Field label="דגם" required error={errors.modelId?.message}>
          {(p) => (
            <AppSelect
              {...p}
              value={watch('modelId') ?? ''}
              onChange={(v) => {
                setValue('modelId', v, { shouldDirty: true, shouldValidate: submitCount > 0 });
                setRequestIds([]);
              }}
              placeholder="בחרו דגם"
              options={catalogs.models.map((m) => ({ value: m.id, label: m.name }))}
            />
          )}
        </Field>
        <Field label="מידה (רוחב X עומק)" required error={errors.seatSizeId?.message}>
          {(p) => (
            <AppSelect
              {...p}
              value={watch('seatSizeId') ?? ''}
              onChange={(v) => {
                setValue('seatSizeId', v, { shouldDirty: true, shouldValidate: submitCount > 0 });
                setRequestIds([]);
              }}
              placeholder="בחרו מידה"
              options={catalogs.seatSizes.map((size) => ({ value: size.id, label: formatSeatSize(size) }))}
            />
          )}
        </Field>
        <fieldset className={`sm:col-span-2 ${hideOwnership ? 'hidden' : ''}`} data-invalid={errors.ownership ? 'true' : undefined}>
          <legend className="mb-1 font-medium text-navy-900">של מי הכיסא</legend>
          <div className="flex flex-wrap gap-x-6">
            {(
              [
                ['institution', 'של המוסד'],
                ['private', 'פרטי'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-navy-900">
                <input
                  type="radio"
                  value={value}
                  {...register('ownership')}
                  disabled={Boolean(wheelchairId) && !assignment && value === 'private' && initial.ownership !== 'private'}
                  className="size-5 accent-teal-700"
                />
                {label}
              </label>
            ))}
          </div>
          <p className="text-sm text-navy-600">
            {wheelchairId
              ? assignment
                ? `כיסא פרטי נשאר תמיד אצל ${assignment.patientDisplayName}.`
                : 'כיסא פרטי מוסיפים ישירות לבעלים שלו (הוספת כיסא).'
              : 'כיסא פרטי משויך לבעלים שלו בלבד ולא מוצע לאחרים.'}
          </p>
          {errors.ownership?.message ? <p className="text-sm font-medium text-red-700">{errors.ownership.message}</p> : null}
        </fieldset>
        {newPrivate ? (
          <div className="sm:col-span-2" data-invalid={errors.ownerPatientId ? 'true' : undefined}>
            <p className="mb-2 font-medium text-navy-900">הבעלים *</p>
            <PatientPicker
              selected={owner}
              onSelect={(p) => {
                setOwner(p);
                setValue('ownerPatientId', p.id, { shouldDirty: true, shouldValidate: submitCount > 0 });
              }}
              error={errors.ownerPatientId?.message ?? null}
            />
          </div>
        ) : assignment ? (
          <div className="rounded-lg bg-navy-50 p-3 text-navy-800 sm:col-span-2">
            <p className="font-medium">מיקום: מחלקת {assignment.patientDepartmentName}</p>
            <p className="text-sm text-navy-700">
              הכיסא משויך ל{assignment.patientDisplayName}, ולכן הוא נמצא במחלקה של המטופל/ת. בהחזרת הכיסא בוחרים
              לאיזה מחסן הוא חוזר.
            </p>
          </div>
        ) : (
          <Field
            label="מחסן"
            required
            hint={wheelchairId ? 'העברה למחסן אחר תירשם בהיסטוריית התנועות.' : 'היכן הכיסא נשמר כשאינו משויך למטופל.'}
            error={errors.storageLocationId?.message}
          >
            {(p) => (
              <AppSelect
              {...p}
              value={watch('storageLocationId') ?? ''}
              onChange={(v) => setValue('storageLocationId', v, { shouldDirty: true, shouldValidate: submitCount > 0 })}
              placeholder="בחרו מחסן"
              options={storageRooms.map((l) => ({ value: l.id, label: l.name }))}
            />
            )}
          </Field>
        )}
        {asksRequest ? (
          <div className="empty:hidden sm:col-span-2">
            <RequestChoice modelId={watch('modelId') ?? ''} seatSizeId={watch('seatSizeId') ?? ''} max={1} value={requestIds} onChange={setRequestIds} />
          </div>
        ) : null}
        <Field label="תאריך רכישה" hint="גיל הכיסא מחושב מתאריך זה." error={errors.acquisitionDate?.message}>
          {(p) => <input {...p} {...register('acquisitionDate')} type="date" className={inputClass} />}
        </Field>
        <Field label="יצרן (רשות)" error={errors.manufacturer?.message}>
          {(p) => <input {...p} {...register('manufacturer')} className={inputClass} autoComplete="off" />}
        </Field>
        <div className="sm:col-span-2">
          <Field label="הערות (רשות)" hint="אין לרשום כאן מידע רפואי או פרטים מזהים של מטופלים." error={errors.notes?.message}>
            {(p) => <textarea {...p} {...register('notes')} rows={3} className={`${inputClass} py-2`} />}
          </Field>
        </div>
      </FormSection>
      {/* Phones: room after the last field, so it can be scrolled above the "ביטול / שמירה" bar (2026-12-08). */}
      <div aria-hidden="true" className="h-24 lg:hidden" />

      <div className="sticky bottom-20 z-10 flex flex-wrap justify-end gap-2 rounded-xl border border-navy-100 bg-white/95 p-3 shadow-lg backdrop-blur lg:bottom-4">
        <button
          type="button"
          className={buttonClass('secondary')}
          onClick={() => (isDirty ? setConfirmCancel(true) : navigate(cancelTarget))}
        >
          ביטול
        </button>
        <button type="submit" className={buttonClass('primary')} disabled={isSubmitting}>
          <Save aria-hidden="true" className="size-5" />
          {isSubmitting ? 'שומר…' : 'שמירה'}
        </button>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        title="לצאת בלי לשמור?"
        message="השינויים שביצעת בטופס לא יישמרו."
        confirmLabel="יציאה בלי שמירה"
        cancelLabel="חזרה לטופס"
        confirmVariant="danger"
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => navigate(cancelTarget)}
      />
    </form>
  );
}

/** A new PRIVATE chair inside "הוספת כיסאות" (2026-12-08): the same fields as the chair form, one chair, its owner chosen. */
export function NewPrivateChairForm({ catalogs }: { catalogs: Catalogs }) {
  return <WheelchairForm catalogs={catalogs} initial={{ ...newChairDefaults(), ownership: 'private' }} assignment={null} hideOwnership />;
}

export function WheelchairFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const catalogs = useCatalogs();
  const existing = useWheelchair(id);

  const title = isEdit ? 'עריכת כיסא' : 'הוספת כיסא חדש';

  let body: ReactNode;
  if (catalogs.isPending || (isEdit && existing.isPending)) body = <LoadingState />;
  else if (catalogs.isError || (isEdit && existing.isError)) {
    body = (
      <ErrorState
        onRetry={() => {
          void catalogs.refetch();
          if (isEdit) void existing.refetch();
        }}
      />
    );
  } else {
    const w = existing.data?.wheelchair;
    body = (
      <WheelchairForm
        key={w?.id ?? 'new'}
        catalogs={catalogs.data}
        initial={w ? toFormInput(w) : newChairDefaults()}
        wheelchairId={w?.id}
        assetCode={w?.assetCode}
        assignment={existing.data?.currentAssignment ?? null}
      />
    );
  }

  return (
    <>
      <PageHeader
        title={existing.data ? <>{title} <span className="ltr-nums">{existing.data.wheelchair.assetCode}</span></> : title}
      />
      <div className="mb-6">
        <DemoNotice />
      </div>
      {body}
    </>
  );
}
