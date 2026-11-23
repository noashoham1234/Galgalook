import { zodResolver } from '@hookform/resolvers/zod';
import {
  ARMREST_TYPES,
  CONDITIONS,
  FOOTREST_TYPES,
  SEAT_DEPTH_RANGE,
  SEAT_WIDTH_RANGE,
  wheelchairFormSchema,
  type Wheelchair,
  type WheelchairFormInput,
  type WheelchairFormValues,
} from '@galgalook/shared';
import { ArrowRight, Save } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { useCatalogs, useSaveWheelchair, useWheelchair } from '../../api/hooks.ts';
import type { Catalogs } from '../../api/types.ts';
import { DemoNotice } from '../../components/DemoBadge.tsx';
import { Field } from '../../components/Field.tsx';
import { ConfirmDialog } from '../../components/Modal.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { ErrorState, LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { armrestLabels, conditionLabels, footrestLabels, locationTypeLabels } from '../../i18n/he.ts';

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
    categoryId: w.categoryId,
    seatWidthCm: w.seatWidthCm,
    seatDepthCm: w.seatDepthCm,
    footrestType: w.footrestType,
    armrestType: w.armrestType,
    acquisitionDate: w.acquisitionDate,
    serialNumber: w.serialNumber ?? '',
    accessoryIds: w.accessoryIds,
    notes: w.notes ?? '',
    condition: w.condition,
    lastReportedLocationId: w.lastReportedLocationId ?? '',
  };
}

function WheelchairForm({
  catalogs,
  initial,
  wheelchairId,
  assetCode,
}: {
  catalogs: Catalogs;
  initial: Partial<WheelchairFormInput>;
  wheelchairId?: string;
  assetCode?: string;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const save = useSaveWheelchair(wheelchairId);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const cancelTarget = wheelchairId ? `/wheelchairs/${wheelchairId}` : '/wheelchairs';

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isDirty, isSubmitting, submitCount },
  } = useForm<WheelchairFormInput, unknown, WheelchairFormValues>({
    resolver: zodResolver(wheelchairFormSchema),
    defaultValues: initial,
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await save.mutateAsync(values);
      toast.show(
        wheelchairId
          ? `השינויים בכיסא ${saved.assetCode} נשמרו (בדפדפן בלבד – נתוני הדגמה)`
          : `כיסא חדש נוצר: ${saved.assetCode} (בדפדפן בלבד – נתוני הדגמה)`,
        'success',
      );
      navigate(`/wheelchairs/${saved.id}`);
    } catch {
      toast.show('השמירה נכשלה. נסו שוב.', 'error');
    }
  });

  const errorCount = Object.keys(errors).length;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {submitCount > 0 && errorCount > 0 ? (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
          <p className="font-semibold">לא ניתן לשמור: יש {errorCount === 1 ? 'שדה אחד' : `${errorCount} שדות`} שדורשים תיקון.</p>
          <p className="text-sm">השדות מסומנים באדום למטה.</p>
        </div>
      ) : null}

      <FormSection title="זיהוי ודגם">
        <Field label="קוד כיסא" hint={assetCode ? 'קוד הכיסא קבוע ואינו ניתן לשינוי.' : 'קוד הכיסא ייווצר אוטומטית בשמירה.'}>
          {(p) => <input {...p} className={inputClass} value={assetCode ?? 'ייווצר אוטומטית'} disabled readOnly />}
        </Field>
        <Field label="מספר סידורי" hint="אופציונלי" error={errors.serialNumber?.message}>
          {(p) => <input {...p} {...register('serialNumber')} className={`${inputClass} ltr-nums`} autoComplete="off" />}
        </Field>
        <Field label="דגם" required error={errors.modelId?.message}>
          {(p) => (
            <select
              {...p}
              {...register('modelId', {
                onChange: (e: { target: { value: string } }) => {
                  const model = catalogs.models.find((m) => m.id === e.target.value);
                  if (model) setValue('categoryId', model.categoryId, { shouldValidate: submitCount > 0, shouldDirty: true });
                },
              })}
              className={inputClass}
            >
              <option value="">בחרו דגם</option>
              {catalogs.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} – {m.manufacturer}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="קטגוריה" required hint="מתמלאת לפי הדגם, ואפשר לשנות." error={errors.categoryId?.message}>
          {(p) => (
            <select {...p} {...register('categoryId')} className={inputClass}>
              <option value="">בחרו קטגוריה</option>
              {catalogs.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="תאריך רכישה" required hint="גיל הכיסא מחושב מתאריך זה." error={errors.acquisitionDate?.message}>
          {(p) => <input {...p} {...register('acquisitionDate')} type="date" max={today} className={inputClass} />}
        </Field>
      </FormSection>

      <FormSection title="מידות ומבנה">
        <Field
          label='רוחב מושב (ס"מ)'
          required
          hint={`בין ${SEAT_WIDTH_RANGE.min} ל־${SEAT_WIDTH_RANGE.max}`}
          error={errors.seatWidthCm?.message}
        >
          {(p) => (
            <input
              {...p}
              {...register('seatWidthCm', { valueAsNumber: true })}
              type="number"
              inputMode="numeric"
              min={SEAT_WIDTH_RANGE.min}
              max={SEAT_WIDTH_RANGE.max}
              className={inputClass}
            />
          )}
        </Field>
        <Field
          label='עומק מושב (ס"מ)'
          required
          hint={`בין ${SEAT_DEPTH_RANGE.min} ל־${SEAT_DEPTH_RANGE.max}`}
          error={errors.seatDepthCm?.message}
        >
          {(p) => (
            <input
              {...p}
              {...register('seatDepthCm', { valueAsNumber: true })}
              type="number"
              inputMode="numeric"
              min={SEAT_DEPTH_RANGE.min}
              max={SEAT_DEPTH_RANGE.max}
              className={inputClass}
            />
          )}
        </Field>
        <Field label="משענת רגליים" required error={errors.footrestType?.message}>
          {(p) => (
            <select {...p} {...register('footrestType')} className={inputClass}>
              <option value="">בחרו סוג</option>
              {FOOTREST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {footrestLabels[t]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="משענת ידיים" required error={errors.armrestType?.message}>
          {(p) => (
            <select {...p} {...register('armrestType')} className={inputClass}>
              <option value="">בחרו סוג</option>
              {ARMREST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {armrestLabels[t]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 font-medium text-navy-900">אביזרים</legend>
          <div className="grid gap-x-5 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
            {catalogs.accessories.map((a) => (
              <label key={a.id} className="flex min-h-11 cursor-pointer items-center gap-2 text-navy-800">
                <input type="checkbox" value={a.id} {...register('accessoryIds')} className="size-5 accent-teal-700" />
                {a.name}
              </label>
            ))}
          </div>
        </fieldset>
      </FormSection>

      <FormSection title="מצב ומיקום">
        <Field label="מצב תקינות" required error={errors.condition?.message}>
          {(p) => (
            <select {...p} {...register('condition')} className={inputClass}>
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {conditionLabels[c]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          label="מיקום מדווח"
          hint={wheelchairId ? 'שינוי המיקום יירשם כתנועה בהיסטוריית המיקומים.' : 'אופציונלי. היכן הכיסא נמצא כרגע.'}
          error={errors.lastReportedLocationId?.message}
        >
          {(p) => (
            <select {...p} {...register('lastReportedLocationId')} className={inputClass}>
              <option value="">{wheelchairId ? 'ללא שינוי' : 'לא ידוע'}</option>
              {catalogs.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({locationTypeLabels[l.type]})
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="sm:col-span-2">
          <Field label="הערות" hint="אין לרשום כאן מידע רפואי או פרטים מזהים של מטופלים." error={errors.notes?.message}>
            {(p) => <textarea {...p} {...register('notes')} rows={3} className={`${inputClass} py-2`} />}
          </Field>
        </div>
      </FormSection>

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

export function WheelchairFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const catalogs = useCatalogs();
  const existing = useWheelchair(id);

  const title = isEdit ? 'עריכת כיסא' : 'הוספת כיסא חדש';
  const back = (
    <Link
      to={id ? `/wheelchairs/${id}` : '/wheelchairs'}
      className="mb-4 inline-flex min-h-11 items-center gap-1 text-navy-700 hover:text-teal-700"
    >
      <ArrowRight aria-hidden="true" className="size-5" />
      {id ? 'חזרה לפרטי הכיסא' : 'חזרה לרשימת הכיסאות'}
    </Link>
  );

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
        initial={w ? toFormInput(w) : { condition: 'ready', accessoryIds: [], serialNumber: '', notes: '', lastReportedLocationId: '' }}
        wheelchairId={w?.id}
        assetCode={w?.assetCode}
      />
    );
  }

  return (
    <>
      {back}
      <PageHeader
        title={existing.data ? <>{title} <span className="ltr-nums">{existing.data.wheelchair.assetCode}</span></> : title}
        description="שדות המסומנים ב־* הם שדות חובה."
      />
      <div className="mb-6">
        <DemoNotice />
      </div>
      {body}
    </>
  );
}
