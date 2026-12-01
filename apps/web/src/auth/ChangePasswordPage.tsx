import { zodResolver } from '@hookform/resolvers/zod';
import { AUTH_RULES, changePasswordSchema, type ChangePasswordInput } from '@galgalook/shared';
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router';
import { ApiError } from '../api/http.ts';
import { Field } from '../components/Field.tsx';
import { LoadingState } from '../components/States.tsx';
import { useToast } from '../components/toast-context.ts';
import { buttonClass } from '../components/ui.ts';
import { AuthPageLayout, FormAlert } from './AuthPageLayout.tsx';
import { PasswordInput } from './PasswordInput.tsx';
import { changePassword, logout } from './session.ts';
import { useAuth } from './useAuth.ts';
import { useFocusFirstError } from '../lib/focusError.ts';

const FIELDS = ['currentPassword', 'newPassword', 'confirmPassword'] as const;

export function ChangePasswordPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm<ChangePasswordInput>({
    shouldFocusError: false,
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  useFocusFirstError(submitCount);

  if (auth.status === 'loading') return <LoadingState label="בודקים חיבור…" />;
  if (auth.status === 'anonymous') return <Navigate to="/login?next=/change-password" replace />;
  const forced = auth.user.mustChangePassword;


  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await changePassword(values);
      toast.show('הסיסמה הוחלפה בהצלחה', 'success');
      navigate('/', { replace: true });
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setServerError('החלפת הסיסמה נכשלה. נסו שוב.');
        return;
      }
      const fieldErrors = error.fieldErrors.filter((e) => (FIELDS as readonly string[]).includes(e.path));
      for (const e of fieldErrors) setError(e.path as (typeof FIELDS)[number], { message: e.message });
      if (fieldErrors.length === 0) setServerError(error.message);
    }
  });

  return (
    <AuthPageLayout title={forced ? 'בחירת סיסמה חדשה' : 'החלפת סיסמה'}>
      {forced ? (
        <FormAlert kind="info">קיבלת סיסמה זמנית. כדי להמשיך, יש לבחור סיסמה חדשה שרק את/ה יודע/ת.</FormAlert>
      ) : null}
      {serverError ? (
        <FormAlert key={serverError} kind="error">
          {serverError}
        </FormAlert>
      ) : null}

      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <Field label={forced ? 'הסיסמה הזמנית' : 'הסיסמה הנוכחית'} error={errors.currentPassword?.message}>
          {(p) => <PasswordInput {...p} {...register('currentPassword')} autoComplete="current-password" />}
        </Field>
        <Field
          label="סיסמה חדשה"
          hint={`לפחות ${AUTH_RULES.passwordMinLength} תווים. כדאי משפט קצר שקל לזכור.`}
          error={errors.newPassword?.message}
        >
          {(p) => <PasswordInput {...p} {...register('newPassword')} autoComplete="new-password" />}
        </Field>
        <Field label="הקלדה חוזרת של הסיסמה החדשה" error={errors.confirmPassword?.message}>
          {(p) => <PasswordInput {...p} {...register('confirmPassword')} autoComplete="new-password" />}
        </Field>
        <button type="submit" className={buttonClass('primary', 'w-full')} disabled={isSubmitting}>
          <KeyRound aria-hidden="true" className="size-5" />
          {isSubmitting ? 'שומרים…' : 'שמירת הסיסמה'}
        </button>
      </form>

      <div className="mt-6 text-center">
        {forced ? (
          <button
            type="button"
            className={buttonClass('ghost')}
            onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
          >
            יציאה מהמערכת
          </button>
        ) : (
          <Link to="/" className={buttonClass('ghost')}>
            ביטול וחזרה למערכת
          </Link>
        )}
      </div>
    </AuthPageLayout>
  );
}
