import { zodResolver } from '@hookform/resolvers/zod';
import {
  createUserSchema,
  updateUserSchema,
  USER_ROLES,
  type CreateUserInput,
  type ManagedUser,
  type TemporaryPasswordResponse,
  type UpdateUserInput,
} from '@galgalook/shared';
import { Check, Copy } from 'lucide-react';
import { useState, type SelectHTMLAttributes } from 'react';
import { useForm, type FieldValues, type Path, type UseFormSetError } from 'react-hook-form';
import { ApiError } from '../../api/http.ts';
import { useCreateUser, useUpdateUser } from '../../api/users.ts';
import { Field } from '../../components/Field.tsx';
import { Modal } from '../../components/Modal.tsx';
import { buttonClass, inputClass } from '../../components/ui.ts';
import { useToast } from '../../components/toast-context.ts';
import { roleDescriptions, roleLabels } from '../../i18n/he.ts';

/** Puts the server's field errors on the form fields; returns a general message if none matched. */
function applyServerErrors<T extends FieldValues>(error: unknown, fields: Array<Path<T>>, setError: UseFormSetError<T>): string | null {
  if (!(error instanceof ApiError)) return 'הפעולה נכשלה. נסו שוב.';
  const matched = error.fieldErrors.filter((e) => (fields as string[]).includes(e.path));
  for (const e of matched) setError(e.path as Path<T>, { message: e.message });
  return matched.length ? null : error.message;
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
    defaultValues: { fullName: '', username: '', role: 'physiotherapist' },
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
      setFormError(applyServerErrors(error, ['fullName', 'username', 'role'], setError));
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
        <Field label="שם מלא" required error={errors.fullName?.message}>
          {(p) => <input {...p} {...register('fullName')} className={inputClass} autoComplete="off" data-autofocus />}
        </Field>
        <Field
          label="שם משתמש"
          required
          hint="אותיות בעברית או באנגלית, ספרות, נקודה, מקף או קו תחתון. בלי רווחים."
          error={errors.username?.message}
        >
          {(p) => (
            <input
              {...p}
              {...register('username')}
              className={`${inputClass} text-right`}
              dir="rtl"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          )}
        </Field>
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
    defaultValues: { fullName: user.fullName, role: user.role },
  });
  const role = watch('role') ?? user.role;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await update.mutateAsync({ id: user.id, ...values, role: isSelf ? undefined : values.role });
      toast.show(`הפרטים של ${values.fullName ?? user.fullName} נשמרו`, 'success');
      onClose();
    } catch (error) {
      setFormError(applyServerErrors(error, ['fullName', 'role'], setError));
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
        <Field label="שם משתמש" hint="שם המשתמש קבוע ואינו ניתן לשינוי.">
          {(p) => <input {...p} value={user.username} disabled readOnly className={`${inputClass} text-right`} dir="rtl" />}
        </Field>
        <Field label="שם מלא" required error={errors.fullName?.message}>
          {(p) => <input {...p} {...register('fullName')} className={inputClass} autoComplete="off" data-autofocus />}
        </Field>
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
          הסיסמה הזמנית של <strong>{result.user.fullName}</strong> (שם משתמש: <span dir="auto">{result.user.username}</span>):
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
