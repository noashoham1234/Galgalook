import { zodResolver } from '@hookform/resolvers/zod';
import {
  createUserSchema,
  formatMobilePhone,
  smsLink,
  temporaryPasswordMessage,
  type TemporaryPasswordKind,
  updateUserSchema,
  whatsAppLink,
  USER_ROLES,
  type CreateUserInput,
  type ManagedUser,
  type TemporaryPasswordResponse,
  type UpdateUserInput,
} from '@galgalook/shared';
import { Check, Copy, MessageSquareText } from 'lucide-react';
import { useState, type SelectHTMLAttributes } from 'react';
import { useForm, type FieldValues, type Path, type UseFormRegisterReturn, type UseFormSetError } from 'react-hook-form';
import { useCatalogs } from '../../api/hooks.ts';
import { ApiError } from '../../api/http.ts';
import { useCreateUser, useUpdateUser } from '../../api/users.ts';
import { Field } from '../../components/Field.tsx';
import { Modal, ModalBody, ModalFooter, modalFormClass } from '../../components/Modal.tsx';
import { buttonClass, inputClass } from '../../components/ui.ts';
import { useToast } from '../../components/toast-context.ts';
import { WhatsAppIcon } from '../../components/WhatsAppIcon.tsx';
import { useIsPhone } from '../../lib/device.ts';
import { roleDescriptions, roleLabels } from '../../i18n/he.ts';
import { useFocusFirstError } from '../../lib/focusError.ts';

/** Puts the server's field errors on the form fields; returns a general message if none matched. */
function applyServerErrors<T extends FieldValues>(error: unknown, fields: Array<Path<T>>, setError: UseFormSetError<T>): string | null {
  if (!(error instanceof ApiError)) return 'הפעולה נכשלה. נסו שוב.';
  const matched = error.fieldErrors.filter((e) => (fields as string[]).includes(e.path));
  for (const e of matched) setError(e.path as Path<T>, { message: e.message });
  return matched.length ? null : error.message;
}

const FULL_NAME_HINT = 'משמש גם לכניסה למערכת, ולכן חייב להיות ייחודי. אם יש כבר עובד/ת בשם הזה, הוסיפו אות או מספר.';

/** "טלפון נייד" – optional; only for sending a temporary password. */
function PhoneField({ error, register }: { error?: string; register: UseFormRegisterReturn }) {
  return (
    <Field label="טלפון נייד" hint="רשות. משמש רק לשליחת סיסמה זמנית בוואטסאפ או ב-SMS. רק מנהלי משתמשים רואים אותו." error={error}>
      {(p) => <input {...p} {...register} type="tel" inputMode="tel" dir="ltr" className={`${inputClass} text-right`} autoComplete="off" placeholder="050-1234567" />}
    </Field>
  );
}

/**
 * "המחלקות שלי" (physiotherapists, 2026-12-01): the departments their lists show by
 * default. A display preference only – they may still work in every department.
 */
function DepartmentsField({ value, onChange }: { value: readonly string[]; onChange: (ids: string[]) => void }) {
  const catalogs = useCatalogs();
  const departments = (catalogs.data?.departments ?? []).filter((d) => d.active);
  const toggle = (id: string, on: boolean) => onChange(on ? [...value, id] : value.filter((v) => v !== id));
  return (
    <fieldset>
      <legend className="font-medium text-navy-900">המחלקות שלי</legend>
      <p className="mb-2 text-sm text-navy-600">מה שהרשימות יציגו לו/ה קודם. אפשר עדיין לעבוד בכל המחלקות.</p>
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
        {departments.map((d) => (
          <label key={d.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 hover:bg-navy-50">
            <input type="checkbox" className="size-5 accent-teal-700" checked={value.includes(d.id)} onChange={(e) => toggle(d.id, e.target.checked)} />
            {d.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function RoleSelect({ value, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} value={value} className={inputClass}>
      {USER_ROLES.map((role) => (
        <option key={role} value={role}>
          {roleLabels[role]}
        </option>
      ))}
    </select>
  );
}

export function AddUserDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (result: TemporaryPasswordResponse) => void;
}) {
  const create = useCreateUser();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting, submitCount },
  } = useForm<CreateUserInput>({
    shouldFocusError: false,
    resolver: zodResolver(createUserSchema),
    defaultValues: { fullName: '', role: 'physiotherapist', mobilePhone: '', departmentIds: [] },
  });
  const role = watch('role');
  const departmentIds = watch('departmentIds') ?? [];

  const close = () => {
    reset();
    setFormError(null);
    onClose();
  };

  useFocusFirstError(submitCount);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await create.mutateAsync({ ...values, departmentIds: values.role === 'physiotherapist' ? values.departmentIds : [] });
      reset();
      onCreated(result);
    } catch (error) {
      setFormError(applyServerErrors(error, ['fullName', 'role', 'mobilePhone'], setError));
    }
  });

  return (
    <Modal open={open} onClose={close} title="הוספת משתמש">
      <form onSubmit={onSubmit} noValidate className={modalFormClass}>
        <ModalBody className="space-y-4 pt-2">
        {formError ? (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">
            {formError}
          </p>
        ) : null}
        <Field label="שם מלא" required hint={FULL_NAME_HINT} error={errors.fullName?.message}>
          {(p) => <input {...p} {...register('fullName')} className={inputClass} autoComplete="off" data-autofocus />}
        </Field>
        <PhoneField error={errors.mobilePhone?.message} register={register('mobilePhone')} />
        <Field label="תפקיד" required hint={roleDescriptions[role]} error={errors.role?.message}>
          {(p) => <RoleSelect {...p} {...register('role')} />}
        </Field>
        {role === 'physiotherapist' ? <DepartmentsField value={departmentIds} onChange={(ids) => setValue('departmentIds', ids)} /> : null}
        <p className="text-sm text-navy-600">המערכת תיצור סיסמה זמנית ותציג אותה פעם אחת. בכניסה הראשונה תתבקש סיסמה חדשה.</p>
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={close}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary')} disabled={isSubmitting}>
            {isSubmitting ? 'מוסיפים…' : 'הוספה'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

export function EditUserDialog({ user, isSelf, onClose }: { user: ManagedUser | null; isSelf: boolean; onClose: () => void }) {
  return user ? <EditUserForm key={user.id} user={user} isSelf={isSelf} onClose={onClose} /> : null;
}

function EditUserForm({ user, isSelf, onClose }: { user: ManagedUser; isSelf: boolean; onClose: () => void }) {
  const update = useUpdateUser();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    watch,
    formState: { errors, isSubmitting, submitCount },
  } = useForm<UpdateUserInput>({
    shouldFocusError: false,
    resolver: zodResolver(updateUserSchema),
    defaultValues: {
      fullName: user.fullName,
      role: user.role,
      mobilePhone: user.mobilePhone ? formatMobilePhone(user.mobilePhone) : '',
      departmentIds: user.departmentIds,
    },
  });
  const role = watch('role') ?? user.role;
  const departmentIds = watch('departmentIds') ?? [];

  useFocusFirstError(submitCount);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await update.mutateAsync({ id: user.id, ...values, role: isSelf ? undefined : values.role });
      toast.show(`הפרטים של ${values.fullName ?? user.fullName} נשמרו`, 'success');
      onClose();
    } catch (error) {
      setFormError(applyServerErrors(error, ['fullName', 'role', 'mobilePhone'], setError));
    }
  });

  return (
    <Modal open onClose={onClose} title={`עריכת ${user.fullName}`}>
      <form onSubmit={onSubmit} noValidate className={modalFormClass}>
        <ModalBody className="space-y-4 pt-2">
        {formError ? (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">
            {formError}
          </p>
        ) : null}
        <Field label="שם מלא" required hint={`${FULL_NAME_HINT} שינוי השם משנה גם את השם לכניסה.`} error={errors.fullName?.message}>
          {(p) => <input {...p} {...register('fullName')} className={inputClass} autoComplete="off" data-autofocus />}
        </Field>
        <PhoneField error={errors.mobilePhone?.message} register={register('mobilePhone')} />
        <Field
          label="תפקיד"
          hint={isSelf ? 'אי אפשר לשנות את התפקיד של עצמך.' : roleDescriptions[role]}
          error={errors.role?.message}
        >
          {(p) => <RoleSelect {...p} {...register('role')} disabled={isSelf} />}
        </Field>
        {role === 'physiotherapist' ? <DepartmentsField value={departmentIds} onChange={(ids) => setValue('departmentIds', ids)} /> : null}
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

/**
 * Shows a new temporary password once. On a computer: a "העתקה" button. On a
 * phone: the password itself is the copy button ("לחיצה להעתקה"). Always on
 * one line.
 */
export function TemporaryPasswordDialog({
  result,
  kind,
  onClose,
}: {
  result: TemporaryPasswordResponse | null;
  kind: 'created' | 'reset';
  onClose: () => void;
}) {
  const phone = useIsPhone();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  if (!result) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.temporaryPassword);
      setCopied(true);
      toast.show('הסיסמה הועתקה', 'success');
    } catch {
      setCopied(false);
    }
  };
  const close = () => {
    setCopied(false);
    onClose();
  };
  const passwordText = (
    <code
      dir="ltr"
      className="block text-center font-mono text-xl font-bold tracking-wide whitespace-nowrap text-navy-950 sm:text-2xl sm:tracking-wider"
      data-testid="temporary-password"
    >
      {result.temporaryPassword}
    </code>
  );
  return (
    <Modal open onClose={close} title={kind === 'created' ? 'המשתמש נוסף' : 'הסיסמה אופסה'} role="alertdialog">
      <ModalBody className="space-y-4 pt-1">
        <p className="text-navy-800">
          הסיסמה הזמנית של <strong>{result.user.fullName}</strong>
        </p>
        {phone ? (
          <div>
            <button
              type="button"
              onClick={() => void copy()}
              className="w-full rounded-lg border-2 border-dashed border-teal-300 bg-teal-50 p-3 active:bg-teal-100"
              aria-label={`העתקת הסיסמה ${result.temporaryPassword}`}
            >
              {passwordText}
            </button>
            <p className="mt-1 text-center text-sm text-navy-600">{copied ? 'הועתק' : 'לחיצה להעתקה'}</p>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border-2 border-dashed border-teal-300 bg-teal-50 p-3">
            <div className="min-w-0 flex-1">{passwordText}</div>
            <button type="button" onClick={() => void copy()} className={buttonClass('secondary')}>
              {copied ? <Check aria-hidden="true" className="size-5" /> : <Copy aria-hidden="true" className="size-5" />}
              {copied ? 'הועתק' : 'העתקה'}
            </button>
          </div>
        )}
        <SendButtons result={result} kind={kind} />
        <p className="text-sm text-navy-700">הסיסמה מוצגת פעם אחת בלבד.</p>
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('primary')} onClick={close} data-autofocus>
            סיימתי
          </button>
        </ModalFooter>
    </Modal>
  );
}

/**
 * Two "שליחה" buttons side by side (WhatsApp – green icon; SMS on phones only):
 * they open a ready message to the user's phone in the manager's own app – the
 * manager presses "send". The system itself sends nothing and keeps no copy.
 */
function SendButtons({ result, kind }: { result: TemporaryPasswordResponse; kind: TemporaryPasswordKind }) {
  // SMS only on a phone (a computer has no SMS app); WhatsApp Web on a computer, the app on a phone.
  const phoneDevice = useIsPhone();
  const [opened, setOpened] = useState<'whatsapp' | 'sms' | null>(null);
  const phone = result.user.mobilePhone;
  const row = phoneDevice ? 'grid grid-cols-2 gap-2' : 'flex flex-wrap gap-2';
  if (!phone) {
    return (
      <div className="space-y-1">
        <div className={row}>
          <button type="button" className={buttonClass('secondary')} disabled aria-label={`שליחה בוואטסאפ – ${NO_PHONE_HINT}`}>
            <WhatsAppIcon />
            שליחה
          </button>
          {phoneDevice ? (
            <button type="button" className={buttonClass('secondary')} disabled aria-label={`שליחה ב-SMS – ${NO_PHONE_HINT}`}>
              <MessageSquareText aria-hidden="true" className="size-5" />
              שליחה
            </button>
          ) : null}
        </div>
        <p aria-hidden="true" className="text-sm text-navy-600">
          {NO_PHONE_HINT}
        </p>
      </div>
    );
  }
  const message = (channel: 'whatsapp' | 'sms') => temporaryPasswordMessage(result.user.fullName, result.temporaryPassword, kind, channel);
  return (
    <div className="space-y-2">
      <div className={row}>
        <a
          href={whatsAppLink(phone, message('whatsapp'), phoneDevice ? 'phone' : 'computer')}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass('secondary')}
          aria-label="שליחה בוואטסאפ"
          onClick={() => setOpened('whatsapp')}
        >
          <WhatsAppIcon />
          שליחה
        </a>
        {phoneDevice ? (
          <a href={smsLink(phone, message('sms'))} className={buttonClass('secondary')} aria-label="שליחה ב-SMS" onClick={() => setOpened('sms')}>
            <MessageSquareText aria-hidden="true" className="size-5 text-navy-700" />
            שליחה
          </a>
        ) : null}
      </div>
      {opened ? (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 font-medium text-amber-950 ring-1 ring-amber-300">
          {opened === 'whatsapp' ? "לחצו 'שלח' בוואטסאפ כדי לשלוח." : "לחצו 'שלח' באפליקציית ההודעות כדי לשלוח."}
        </p>
      ) : (
        <p className="text-sm text-navy-600">
          הודעה מוכנה למספר <span className="ltr-nums">{formatMobilePhone(phone)}</span>.
        </p>
      )}
    </div>
  );
}

const NO_PHONE_HINT = 'לא הוזן טלפון נייד לעובד/ת – אפשר להעתיק את הסיסמה ולמסור אותה.';
