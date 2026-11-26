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
import { Check, Copy, MessageCircle, MessageSquareText } from 'lucide-react';
import { useState, type SelectHTMLAttributes } from 'react';
import { useForm, type FieldValues, type Path, type UseFormRegisterReturn, type UseFormSetError } from 'react-hook-form';
import { ApiError } from '../../api/http.ts';
import { useCreateUser, useUpdateUser } from '../../api/users.ts';
import { Field } from '../../components/Field.tsx';
import { Modal } from '../../components/Modal.tsx';
import { buttonClass, inputClass } from '../../components/ui.ts';
import { useToast } from '../../components/toast-context.ts';
import { useIsPhone } from '../../lib/device.ts';
import { roleDescriptions, roleLabels } from '../../i18n/he.ts';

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
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateUserInput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { fullName: '', role: 'physiotherapist', mobilePhone: '' },
  });
  const role = watch('role');

  const close = () => {
    reset();
    setFormError(null);
    onClose();
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await create.mutateAsync(values);
      reset();
      onCreated(result);
    } catch (error) {
      setFormError(applyServerErrors(error, ['fullName', 'role', 'mobilePhone'], setError));
    }
  });

  return (
    <Modal open={open} onClose={close} title="הוספת משתמש">
      <form onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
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
        <p className="text-sm text-navy-600">המערכת תיצור סיסמה זמנית ותציג אותה פעם אחת. בכניסה הראשונה תתבקש סיסמה חדשה.</p>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" className={buttonClass('secondary')} onClick={close}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary')} disabled={isSubmitting}>
            {isSubmitting ? 'מוסיפים…' : 'הוספה'}
          </button>
        </div>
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
    watch,
    formState: { errors, isSubmitting },
  } = useForm<UpdateUserInput>({
    resolver: zodResolver(updateUserSchema),
    defaultValues: { fullName: user.fullName, role: user.role, mobilePhone: user.mobilePhone ? formatMobilePhone(user.mobilePhone) : '' },
  });
  const role = watch('role') ?? user.role;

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
      <form onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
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

/** Shows a new temporary password once, with a copy button. */
export function TemporaryPasswordDialog({
  result,
  kind,
  onClose,
}: {
  result: TemporaryPasswordResponse | null;
  kind: 'created' | 'reset';
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  if (!result) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.temporaryPassword);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const close = () => {
    setCopied(false);
    onClose();
  };
  return (
    <Modal open onClose={close} title={kind === 'created' ? 'המשתמש נוסף' : 'הסיסמה אופסה'} role="alertdialog">
      <div className="mt-3 space-y-4">
        <p className="text-navy-800">
          הסיסמה הזמנית של <strong>{result.user.fullName}</strong>
        </p>
        <div className="flex items-center gap-2 rounded-lg border-2 border-dashed border-teal-300 bg-teal-50 p-3">
          <code dir="ltr" className="flex-1 text-center font-mono text-2xl font-bold tracking-wider text-navy-950" data-testid="temporary-password">
            {result.temporaryPassword}
          </code>
          <button type="button" onClick={() => void copy()} className={buttonClass('secondary')}>
            {copied ? <Check aria-hidden="true" className="size-5" /> : <Copy aria-hidden="true" className="size-5" />}
            {copied ? 'הועתק' : 'העתקה'}
          </button>
        </div>
        <SendButtons result={result} kind={kind} />
        <p className="text-sm text-navy-700">
          הסיסמה מוצגת <strong>פעם אחת בלבד</strong>. מסרו אותה לעובד/ת באופן אישי. בכניסה הראשונה המערכת תבקש לבחור סיסמה חדשה.
        </p>
        <div className="flex justify-end">
          <button type="button" className={buttonClass('primary')} onClick={close} data-autofocus>
            סיימתי
          </button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * "שליחה בוואטסאפ" / "שליחה ב-SMS": open a ready message to the user's phone
 * in the manager's own app – the manager presses "send". The system itself
 * sends nothing and keeps no copy of the password.
 */
function SendButtons({ result, kind }: { result: TemporaryPasswordResponse; kind: TemporaryPasswordKind }) {
  // SMS only on a phone (a computer has no SMS app); WhatsApp Web on a computer, the app on a phone.
  const phoneDevice = useIsPhone();
  const [opened, setOpened] = useState<'whatsapp' | 'sms' | null>(null);
  const phone = result.user.mobilePhone;
  if (!phone) {
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass('secondary')} disabled>
            <MessageCircle aria-hidden="true" className="size-5" />
            שליחה בוואטסאפ
            <span className="sr-only"> – {NO_PHONE_HINT}</span>
          </button>
          {phoneDevice ? (
            <button type="button" className={buttonClass('secondary')} disabled>
              <MessageSquareText aria-hidden="true" className="size-5" />
              שליחה ב-SMS
              <span className="sr-only"> – {NO_PHONE_HINT}</span>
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
      <div className="flex flex-wrap gap-2">
        <a
          href={whatsAppLink(phone, message('whatsapp'), phoneDevice ? 'phone' : 'computer')}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass('secondary')}
          onClick={() => setOpened('whatsapp')}
        >
          <MessageCircle aria-hidden="true" className="size-5" />
          שליחה בוואטסאפ
        </a>
        {phoneDevice ? (
          <a href={smsLink(phone, message('sms'))} className={buttonClass('secondary')} onClick={() => setOpened('sms')}>
            <MessageSquareText aria-hidden="true" className="size-5" />
            שליחה ב-SMS
          </a>
        ) : null}
      </div>
      {opened ? (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 font-medium text-amber-950 ring-1 ring-amber-300">
          {opened === 'whatsapp'
            ? 'ההודעה עוד לא נשלחה. בוואטסאפ שנפתח, לחצו על כפתור השליחה.'
            : 'ההודעה עוד לא נשלחה. באפליקציית ההודעות שנפתחה, לחצו על כפתור השליחה.'}
        </p>
      ) : (
        <p className="text-sm text-navy-600">
          נפתחת הודעה מוכנה למספר <span className="ltr-nums">{formatMobilePhone(phone)}</span>. נשאר רק ללחוץ &quot;שלח&quot;.
        </p>
      )}
    </div>
  );
}

const NO_PHONE_HINT = 'לא הוזן טלפון נייד לעובד/ת. אפשר להוסיף אותו ב"עריכה" ואז לאפס סיסמה, או להעתיק ולמסור באופן אישי.';
