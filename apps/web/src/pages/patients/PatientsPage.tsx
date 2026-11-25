import { zodResolver } from '@hookform/resolvers/zod';
import {
  formatPatientName,
  patientFormSchema,
  type PatientFormInput,
  type PatientFormValues,
  type PatientListItem,
  type PatientQuery,
} from '@galgalook/shared';
import { Pencil, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { usePatients, useSavePatient } from '../../api/patients.ts';
import { useCan, useDeniedHint } from '../../auth/useCan.ts';
import { Field } from '../../components/Field.tsx';
import { Modal } from '../../components/Modal.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';

const FORM_FIELDS = ['internalId', 'firstName', 'lastName', 'departmentId', 'active'] as const;

function PatientDialog({ patient, onClose }: { patient: PatientListItem | null; onClose: () => void }) {
  const catalogs = useCatalogs();
  const save = useSavePatient();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<PatientFormInput, unknown, PatientFormValues>({
    resolver: zodResolver(patientFormSchema),
    defaultValues: patient
      ? { internalId: patient.internalId, firstName: patient.firstName, lastName: patient.lastName, departmentId: patient.departmentId, active: patient.active }
      : { internalId: '', firstName: '', lastName: '', departmentId: '', active: true },
  });
  const departmentId = watch('departmentId');
  const departments = catalogs.data?.departments ?? [];
  const newDepartment = departments.find((d) => d.id === departmentId);
  const moving = Boolean(patient && departmentId && departmentId !== patient.departmentId);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const saved = await save.mutateAsync({ id: patient?.id, values });
      if (moving && patient?.currentChair) {
        toast.show(`${saved.displayName} הועבר/ה למחלקת ${saved.departmentName}. הכיסא ${patient.currentChair.assetCode} עבר יחד איתו/ה.`, 'success');
      } else {
        toast.show(patient ? `הפרטים של ${saved.displayName} נשמרו` : `${saved.displayName} נוסף/ה`, 'success');
      }
      onClose();
    } catch (error) {
      if (!(error instanceof ApiError)) return setFormError('השמירה נכשלה. נסו שוב.');
      const matched = error.fieldErrors.filter((e) => (FORM_FIELDS as readonly string[]).includes(e.path));
      for (const e of matched) setError(e.path as (typeof FORM_FIELDS)[number], { message: e.message });
      if (matched.length === 0) setFormError(error.message);
    }
  });

  return (
    <Modal open onClose={onClose} title={patient ? `עריכת ${patient.displayName}` : 'הוספת מטופל/ת'}>
      <form onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
        {formError ? (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">
            {formError}
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="שם משפחה" required error={errors.lastName?.message}>
            {(p) => <input {...p} {...register('lastName')} className={inputClass} autoComplete="off" data-autofocus />}
          </Field>
          <Field label="שם פרטי" required error={errors.firstName?.message}>
            {(p) => <input {...p} {...register('firstName')} className={inputClass} autoComplete="off" />}
          </Field>
        </div>
        <Field label="מזהה פנימי" required hint="המזהה של המטופל/ת במוסד (לא מספר זהות)." error={errors.internalId?.message}>
          {(p) => <input {...p} {...register('internalId')} className={`${inputClass} text-right`} dir="rtl" autoComplete="off" />}
        </Field>
        <Field label="מחלקה" required error={errors.departmentId?.message}>
          {(p) => (
            <select {...p} {...register('departmentId')} className={inputClass}>
              <option value="">בחרו מחלקה</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        {moving ? (
          <p role="status" className="rounded-lg bg-teal-50 p-3 text-sm text-teal-950">
            {patient?.currentChair
              ? `המטופל/ת יועבר/ו למחלקת ${newDepartment?.name}. הכיסא ${patient.currentChair.assetCode} יעבור יחד איתו/ה, וההעברה תירשם בהיסטוריה.`
              : `המטופל/ת יועבר/ו למחלקת ${newDepartment?.name}.`}
          </p>
        ) : null}
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-navy-900">
          <input type="checkbox" {...register('active')} className="size-5 accent-teal-700" />
          מטופל/ת פעיל/ה
        </label>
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

export function PatientsPage() {
  const canEdit = useCan('patients.edit');
  const deniedHint = useDeniedHint();
  const catalogs = useCatalogs();
  const [filters, setFilters] = useState<PatientQuery>({ status: 'active' });
  const patients = usePatients(filters);
  const [editing, setEditing] = useState<PatientListItem | 'new' | null>(null);

  return (
    <>
      <PageHeader
        title="מטופלים"
        description="רשומות מינימליות: שם, מזהה פנימי ומחלקה. בלי מידע רפואי."
        actions={
          <span className="inline-flex flex-col items-start gap-1">
            <button type="button" className={buttonClass('primary')} disabled={!canEdit} onClick={() => setEditing('new')}>
              <Plus aria-hidden="true" className="size-5" />
              הוספת מטופל/ת
              {canEdit ? null : <span className="sr-only"> – {deniedHint}</span>}
            </button>
            {canEdit ? null : (
              <span aria-hidden="true" className="text-xs text-navy-600">
                {deniedHint}
              </span>
            )}
          </span>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-1.5">
          <label htmlFor="patient-search" className="font-medium text-navy-900">
            חיפוש
          </label>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-navy-400" />
            <input
              id="patient-search"
              type="search"
              className={`${inputClass} ps-10`}
              placeholder="שם משפחה, שם פרטי או מזהה פנימי"
              value={filters.q ?? ''}
              onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value || undefined }))}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1.5 sm:w-52">
          <label htmlFor="patient-department" className="font-medium text-navy-900">
            מחלקה
          </label>
          <select
            id="patient-department"
            className={inputClass}
            value={filters.departmentId ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, departmentId: e.target.value || undefined }))}
          >
            <option value="">כל המחלקות</option>
            {catalogs.data?.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5 sm:w-40">
          <label htmlFor="patient-status" className="font-medium text-navy-900">
            סטטוס
          </label>
          <select
            id="patient-status"
            className={inputClass}
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value as PatientQuery['status'] }))}
          >
            <option value="active">פעילים</option>
            <option value="inactive">לא פעילים</option>
            <option value="all">הכול</option>
          </select>
        </div>
      </div>

      <section className={cardClass} aria-label="רשימת מטופלים" aria-busy={patients.isFetching}>
        {patients.isPending ? (
          <LoadingState label="טוען מטופלים…" />
        ) : patients.isError ? (
          <ErrorState onRetry={() => void patients.refetch()} />
        ) : patients.data.length === 0 ? (
          <EmptyState title="לא נמצאו מטופלים" description="נסו לשנות את החיפוש או את הסינון." />
        ) : (
          <ul className="divide-y divide-navy-100">
            {patients.data.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-lg font-semibold text-navy-950">{formatPatientName(p)}</p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-navy-700">
                    <span>
                      <span className="text-navy-500">מזהה: </span>
                      <span dir="auto">{p.internalId}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>מחלקת {p.departmentName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{p.active ? 'פעיל/ה' : 'לא פעיל/ה'}</span>
                    <span aria-hidden="true">·</span>
                    {p.currentChair ? (
                      <Link to={`/wheelchairs/${p.currentChair.id}`} className="font-medium text-navy-900 underline underline-offset-2 hover:text-teal-700">
                        כיסא <span className="ltr-nums">{p.currentChair.assetCode}</span>
                      </Link>
                    ) : (
                      <span className="text-navy-500">ללא כיסא</span>
                    )}
                  </p>
                </div>
                {canEdit ? (
                  <button
                    type="button"
                    className={buttonClass('secondary')}
                    onClick={() => setEditing(p)}
                    aria-label={`עריכת ${p.displayName}`}
                  >
                    <Pencil aria-hidden="true" className="size-5" />
                    <span className="hidden sm:inline">עריכה</span>
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {editing ? <PatientDialog patient={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
