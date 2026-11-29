import { zodResolver } from '@hookform/resolvers/zod';
import {
  DUPLICATE_PATIENT_NAME,
  formatPatientName,
  patientFormSchema,
  type PatientFormInput,
  type PatientFormValues,
  type PatientListItem,
  type PatientQuery,
  transliterateEnglishName,
  transliterateHebrewName,
} from '@galgalook/shared';
import { AlertTriangle, Pencil, Plus, Printer, Search, Accessibility, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { usePatients, useSavePatient } from '../../api/patients.ts';
import { useCan, useDeniedHint } from '../../auth/useCan.ts';
import { Field, type FieldControlProps } from '../../components/Field.tsx';
import { Modal, ModalBody, ModalFooter, modalFormClass } from '../../components/Modal.tsx';
import { useIsPhone } from '../../lib/device.ts';
import { PlaceDot } from '../../components/PlaceColor.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/States.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';
import { AssignDialog } from '../assignments/AssignmentDialogs.tsx';

const FORM_FIELDS = ['firstName', 'lastName', 'firstNameEn', 'lastNameEn', 'departmentId', 'active'] as const;

type NamePart = 'firstName' | 'lastName' | 'firstNameEn' | 'lastNameEn';
const OTHER_PART: Record<NamePart, NamePart> = { firstName: 'firstNameEn', lastName: 'lastNameEn', firstNameEn: 'firstName', lastNameEn: 'lastName' };

const nameLabelsLink = (ids: string[]) => `/labels?patients=${ids.join(',')}`;

export function PatientDialog({
  patient,
  onClose,
  onMovedWithChair,
}: {
  patient: PatientListItem | null;
  onClose: () => void;
  /** After a department move of a patient with a chair: offer a new name label. */
  onMovedWithChair: (saved: PatientListItem) => void;
}) {
  const catalogs = useCatalogs();
  const save = useSavePatient();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  /** The "same name" warning from the server; the user may continue anyway. */
  const [sameNameWarning, setSameNameWarning] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<PatientFormInput, unknown, PatientFormValues>({
    resolver: zodResolver(patientFormSchema),
    defaultValues: patient
      ? {
          firstName: patient.firstName ?? '',
          lastName: patient.lastName ?? '',
          firstNameEn: patient.firstNameEn ?? '',
          lastNameEn: patient.lastNameEn ?? '',
          departmentId: patient.departmentId,
          active: patient.active,
        }
      : { firstName: '', lastName: '', firstNameEn: '', lastNameEn: '', departmentId: '', active: true },
  });
  const departmentId = watch('departmentId');
  const departments = catalogs.data?.departments ?? [];
  const newDepartment = departments.find((d) => d.id === departmentId);
  const moving = Boolean(patient && departmentId && departmentId !== patient.departmentId);

  const submit = async (values: PatientFormValues, allowDuplicateName: boolean) => {
    setFormError(null);
    try {
      const saved = await save.mutateAsync({ id: patient?.id, values: { ...values, allowDuplicateName } });
      if (moving && patient?.currentChair) {
        toast.show(`${saved.displayName} הועבר/ה למחלקת ${saved.departmentName}. הכיסא ${patient.currentChair.assetCode} עבר יחד איתו/ה.`, 'success');
        onMovedWithChair(saved);
      } else {
        toast.show(patient ? `הפרטים של ${saved.displayName} נשמרו` : `${saved.displayName} נוסף/ה`, 'success');
      }
      onClose();
    } catch (error) {
      if (!(error instanceof ApiError)) return setFormError('השמירה נכשלה. נסו שוב.');
      if (error.code === DUPLICATE_PATIENT_NAME) return setSameNameWarning(error.message);
      const matched = error.fieldErrors.filter((e) => (FORM_FIELDS as readonly string[]).includes(e.path));
      for (const e of matched) setError(e.path as (typeof FORM_FIELDS)[number], { message: e.message });
      if (matched.length === 0) setFormError(error.message);
    }
  };
  const onSubmit = handleSubmit((values) => submit(values, false));
  /**
   * Automatic suggestion in both directions (decided 2026-11-26): a name part typed
   * in one language fills the EMPTY other-language field with a transliteration,
   * marked "הוצע אוטומטית" until the user changes it.
   */
  const [suggested, setSuggested] = useState<Set<NamePart>>(() => new Set());
  const mark = (part: NamePart, on: boolean) =>
    setSuggested((cur) => {
      const next = new Set(cur);
      if (on) next.add(part);
      else next.delete(part);
      return next;
    });
  const suggestFrom = (part: NamePart) => {
    const other = OTHER_PART[part];
    const value = (getValues(part) ?? '').trim();
    if (!value || (getValues(other) ?? '').trim()) return;
    const suggestion = part.endsWith('En') ? transliterateEnglishName(value) : transliterateHebrewName(value);
    if (!suggestion) return;
    setValue(other, suggestion, { shouldDirty: true, shouldValidate: true });
    mark(other, true);
  };
  // Editing an existing patient: fill what is missing right away.
  useEffect(() => {
    if (patient) (['lastName', 'firstName', 'lastNameEn', 'firstNameEn'] as const).forEach(suggestFrom);
    // Only once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /**
   * The "suggested" mark sits INSIDE the field (no line is added under it), so
   * nothing moves when it appears – e.g. while the mouse is pressing "שמירה".
   */
  const SUGGESTED_TAG = { english: 'הוצע אוטומטית, אפשר לתקן', hebrew: 'הוצע מאנגלית – לבדוק' } as const;
  const nameInput = (part: NamePart, extra: { autofocus?: boolean } = {}) => {
    const english = part.endsWith('En');
    const isSuggested = suggested.has(part);
    const tagId = `${part}-suggested`;
    return (p: FieldControlProps) => (
      <div className="relative">
        <input
          {...p}
          {...register(part, {
            onChange: () => {
              setSameNameWarning(null);
              mark(part, false);
            },
            onBlur: () => suggestFrom(part),
          })}
          aria-describedby={[p['aria-describedby'], isSuggested ? tagId : null].filter(Boolean).join(' ') || undefined}
          dir={english ? 'ltr' : 'rtl'}
          // Room for the mark on the left side of the field (inline-start for English, inline-end for Hebrew).
          className={`${inputClass} text-right ${isSuggested ? (english ? 'ps-48' : 'border-amber-400 pe-40') : ''}`}
          autoComplete="off"
          data-autofocus={extra.autofocus || undefined}
        />
        {isSuggested ? (
          <span
            id={tagId}
            className={`pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-xs ring-1 ${
              english ? 'bg-teal-50 text-teal-900 ring-teal-200' : 'bg-amber-50 font-medium text-amber-900 ring-amber-300'
            }`}
          >
            {english ? SUGGESTED_TAG.english : SUGGESTED_TAG.hebrew}
          </span>
        ) : null}
      </div>
    );
  };
  const continueAnyway = handleSubmit((values) => submit(values, true));

  return (
    <Modal open onClose={onClose} title={patient ? `עריכת ${patient.displayName}` : 'הוספת מטופל/ת'}>
      <form onSubmit={onSubmit} noValidate className={modalFormClass}>
        <ModalBody className="space-y-4 pt-2">
        {formError ? (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">
            {formError}
          </p>
        ) : null}
        <fieldset className="space-y-3">
          <legend className="font-medium text-navy-900">שם המטופל/ת</legend>
          <p className="text-sm text-navy-600">
            אפשר למלא בעברית או באנגלית. השפה השנייה תוצע אוטומטית.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="שם משפחה" error={errors.lastName?.message}>
              {nameInput('lastName', { autofocus: true })}
            </Field>
            <Field label="שם פרטי" error={errors.firstName?.message}>
              {nameInput('firstName')}
            </Field>
            <Field label="שם משפחה באנגלית" error={errors.lastNameEn?.message}>
              {nameInput('lastNameEn')}
            </Field>
            <Field label="שם פרטי באנגלית" error={errors.firstNameEn?.message}>
              {nameInput('firstNameEn')}
            </Field>
          </div>
        </fieldset>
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
          נמצא/ת במוסד
        </label>
        {sameNameWarning ? (
          <div role="alert" className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div className="space-y-2">
              <p>{sameNameWarning}</p>
              <p className="text-sm">אם זה/זו מטופל/ת אחר/ת עם אותו שם, אפשר להמשיך.</p>
              <button type="button" className={buttonClass('secondary')} onClick={() => void continueAnyway()} disabled={isSubmitting}>
                להמשיך בכל זאת
              </button>
            </div>
          </div>
        ) : null}
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary')} disabled={isSubmitting || Boolean(sameNameWarning)}>
            {isSubmitting ? 'שומרים…' : 'שמירה'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

/** After a move: "הדפסת מדבקת שם חדשה" (the name label is on the chair). */
export function NewLabelOffer({ patient, onClose }: { patient: PatientListItem; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title="להדפיס מדבקת שם חדשה?">
      <ModalBody className="space-y-4 pt-1">
        <p className="text-navy-800">
          {patient.displayName} עבר/ה למחלקת {patient.departmentName}. מדבקת השם שעל הכיסא מציגה עדיין את המחלקה הקודמת.
        </p>
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            לא עכשיו
          </button>
          <Link to={nameLabelsLink([patient.id])} className={buttonClass('primary')} data-autofocus>
            <Printer aria-hidden="true" className="size-5" />
            הדפסת מדבקת שם חדשה
          </Link>
        </ModalFooter>
    </Modal>
  );
}

export function PatientsPage() {
  const canEdit = useCan('patients.edit');
  // Printing name labels is for computers (a phone has no selection or print buttons).
  const phone = useIsPhone();
  const canPrint = useCan('labels.print') && !phone;
  const deniedHint = useDeniedHint();
  const catalogs = useCatalogs();
  const navigate = useNavigate();
  const [filters, setFilters] = useState<PatientQuery>({ status: 'active' });
  const patients = usePatients(filters);
  const [editing, setEditing] = useState<PatientListItem | 'new' | null>(null);
  const [moved, setMoved] = useState<PatientListItem | null>(null);
  const canAssign = useCan('assignments.manage');
  /** "שיוך כיסא" from a row (patients in the institution without a chair). */
  const [assigning, setAssigning] = useState<PatientListItem | null>(null);
  /** Multi-select for name labels; kept while filtering. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggle = (id: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const shown = patients.data ?? [];
  const allShownSelected = shown.length > 0 && shown.every((p) => selected.has(p.id));
  const departmentColor = (departmentId: string) => catalogs.data?.locations.find((l) => l.departmentId === departmentId)?.color;

  return (
    <>
      <PageHeader
        title="מטופלים"
        description="רשומות מינימליות: שם ומחלקה. בלי מידע רפואי."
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
              placeholder="שם משפחה או שם פרטי"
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
        <label className="flex min-h-11 cursor-pointer items-center gap-2 font-medium text-navy-900 sm:pb-0.5">
          <input
            type="checkbox"
            className="size-5 accent-teal-700"
            checked={filters.status === 'all'}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.checked ? 'all' : 'active' }))}
          />
          הצגת מטופלים שעזבו
        </label>
      </div>

      <section className={cardClass} aria-label="רשימת מטופלים" aria-busy={patients.isFetching}>
        {patients.isPending ? (
          <LoadingState label="טוען מטופלים…" />
        ) : patients.isError ? (
          <ErrorState onRetry={() => void patients.refetch()} />
        ) : patients.data.length === 0 ? (
          <EmptyState title="לא נמצאו מטופלים" description="נסו לשנות את החיפוש או את הסינון." />
        ) : (
          <>
          {canPrint ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-navy-100 px-4 py-2 text-navy-800">
              <input
                type="checkbox"
                className="size-5 accent-teal-700"
                checked={allShownSelected}
                onChange={(e) => setSelected((current) => {
                  const next = new Set(current);
                  for (const p of shown) {
                    if (e.target.checked) next.add(p.id);
                    else next.delete(p.id);
                  }
                  return next;
                })}
              />
              בחירת כל המטופלים ברשימה
            </label>
          ) : null}
          <ul className="divide-y divide-navy-100">
            {patients.data.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-4">
                {canPrint ? (
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-teal-700"
                    aria-label={`בחירת ${p.displayName}`}
                    checked={selected.has(p.id)}
                    onChange={(e) => toggle(p.id, e.target.checked)}
                  />
                ) : null}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-navy-950">
                    <Link to={`/patients/${p.id}`} className="hover:text-teal-700 hover:underline">
                      {formatPatientName(p)}
                    </Link>
                    {p.active ? null : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 ring-inset">
                        עזב/ה את המוסד
                      </span>
                    )}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-navy-700">
                    <span className="inline-flex items-center gap-1.5">
                      {departmentColor(p.departmentId) ? <PlaceDot color={departmentColor(p.departmentId)!} /> : null}
                      מחלקת {p.departmentName}
                    </span>
                    {/* The dot only where both stay on one line (on a phone it would dangle at the line end). */}
                    <span aria-hidden="true" className="hidden sm:inline">
                      ·
                    </span>
                    {p.currentChair ? (
                      <Link
                        to={`/wheelchairs/${p.currentChair.id}`}
                        className="font-medium text-navy-900 underline underline-offset-2 hover:text-teal-700"
                        aria-label={`כיסא ${p.currentChair.modelName}, מידה ${p.currentChair.seatSizeLabel} (${p.currentChair.assetCode})`}
                      >
                        {p.currentChair.modelName} · <span className="ltr-nums">{p.currentChair.seatSizeLabel}</span>
                      </Link>
                    ) : (
                      <span className="text-navy-500">ללא כיסא</span>
                    )}
                  </p>
                </div>
                {canAssign && p.active && !p.currentChair ? (
                  <button
                    type="button"
                    className={buttonClass('secondary')}
                    onClick={() => setAssigning(p)}
                    aria-label={`שיוך כיסא ל${p.displayName}`}
                  >
                    <Accessibility aria-hidden="true" className="size-5" />
                    <span className="hidden sm:inline">שיוך כיסא</span>
                  </button>
                ) : null}
                {canPrint ? (
                  <Link to={nameLabelsLink([p.id])} className={buttonClass('ghost')} aria-label={`הדפסת מדבקת שם ל${p.displayName}`}>
                    <Printer aria-hidden="true" className="size-5" />
                    <span className="hidden sm:inline">מדבקת שם</span>
                  </Link>
                ) : null}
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
          </>
        )}
      </section>

      {selected.size > 0 ? (
        <div className="sticky bottom-20 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-teal-200 bg-white/95 p-3 shadow-lg backdrop-blur lg:bottom-4">
          <p className="me-auto font-semibold text-navy-950">{selected.size === 1 ? 'נבחר/ה מטופל/ת אחד/ת' : `נבחרו ${selected.size} מטופלים`}</p>
          <button type="button" className={buttonClass('ghost')} onClick={() => setSelected(new Set())}>
            <X aria-hidden="true" className="size-5" />
            ביטול הבחירה
          </button>
          <button type="button" className={buttonClass('primary')} onClick={() => navigate(nameLabelsLink([...selected]))}>
            <Printer aria-hidden="true" className="size-5" />
            הדפסת מדבקות שם
          </button>
        </div>
      ) : null}

      {editing ? (
        <PatientDialog patient={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onMovedWithChair={setMoved} />
      ) : null}
      {assigning ? (
        <AssignDialog
          patient={{ id: assigning.id, displayName: assigning.displayName, departmentName: assigning.departmentName }}
          onClose={() => setAssigning(null)}
        />
      ) : null}
      {moved && !phone ? <NewLabelOffer patient={moved} onClose={() => setMoved(null)} /> : null}
    </>
  );
}
