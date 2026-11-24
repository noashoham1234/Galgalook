import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@galgalook/shared';
import { LogIn } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../api/http.ts';
import { Field } from '../components/Field.tsx';
import { LoadingState } from '../components/States.tsx';
import { buttonClass, inputClass } from '../components/ui.ts';
import { AuthPageLayout, FormAlert } from './AuthPageLayout.tsx';
import { PasswordInput } from './PasswordInput.tsx';
import { safeNextPath } from './safeNextPath.ts';
import { login } from './session.ts';
import { useAuth } from './useAuth.ts';

export function LoginPage() {
  const auth = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNextPath(params.get('next'));
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { username: '', password: '' } });

  if (auth.status === 'loading') return <LoadingState label="בודקים חיבור…" />;
  if (auth.status === 'authenticated') return <Navigate to={next} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await login(values.username, values.password);
      navigate(next, { replace: true });
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'הכניסה נכשלה. נסו שוב.');
    }
  });

  return (
    <AuthPageLayout title="כניסה למערכת">
      {serverError ? <FormAlert kind="error">{serverError}</FormAlert> : null}
      {!serverError && auth.reason === 'expired' ? <FormAlert kind="info">החיבור הסתיים. יש להתחבר מחדש.</FormAlert> : null}
      {!serverError && auth.reason === 'logged-out' ? <FormAlert kind="info">יצאת מהמערכת.</FormAlert> : null}

      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <Field label="שם משתמש" error={errors.username?.message}>
          {(p) => (
            <input
              {...p}
              {...register('username')}
              className={`${inputClass} text-right`}
              dir="rtl"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          )}
        </Field>
        <Field label="סיסמה" error={errors.password?.message}>
          {(p) => <PasswordInput {...p} {...register('password')} autoComplete="current-password" />}
        </Field>
        <button type="submit" className={buttonClass('primary', 'w-full')} disabled={isSubmitting}>
          <LogIn aria-hidden="true" className="size-5" />
          {isSubmitting ? 'נכנסים…' : 'כניסה'}
        </button>
      </form>
      <p className="mt-6 text-sm text-navy-600">שכחת את הסיסמה? פנו למנהל/ת הפיזיותרפיה לקבלת סיסמה זמנית.</p>
    </AuthPageLayout>
  );
}
