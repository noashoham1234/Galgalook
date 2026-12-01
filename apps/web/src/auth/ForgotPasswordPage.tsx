import { zodResolver } from '@hookform/resolvers/zod';
import { FORGOT_PASSWORD_DONE, forgotPasswordSchema } from '@galgalook/shared';
import { ArrowRight, Send } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Link } from 'react-router';
import { ApiError, rawRequest } from '../api/http.ts';
import { Field } from '../components/Field.tsx';
import { buttonClass, inputClass } from '../components/ui.ts';
import { AuthPageLayout, FormAlert } from './AuthPageLayout.tsx';
import { useFocusFirstError } from '../lib/focusError.ts';

type ForgotInput = z.input<typeof forgotPasswordSchema>;

/**
 * "שכחתי סיסמה": the request goes to the user managers (bell). The answer is
 * always the same, also for a name that does not exist. The manager then
 * resets the password and sends a temporary one (WhatsApp / SMS).
 */
export function ForgotPasswordPage() {
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, submitCount },
  } = useForm<ForgotInput>({ shouldFocusError: false, resolver: zodResolver(forgotPasswordSchema), defaultValues: { fullName: '' } });

  useFocusFirstError(submitCount);

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await rawRequest('/auth/forgot-password', { method: 'POST', body: values });
      setDone(true);
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'השליחה נכשלה. נסו שוב.');
    }
  });

  return (
    <AuthPageLayout title="שכחתי סיסמה">
      {done ? (
        <div role="status" className="space-y-4">
          <p className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-teal-950">{FORGOT_PASSWORD_DONE}</p>
          <Link to="/login" className={buttonClass('secondary', 'w-full')}>
            <ArrowRight aria-hidden="true" className="size-5" />
            חזרה לכניסה
          </Link>
        </div>
      ) : (
        <>
          {serverError ? (
            <FormAlert key={serverError} kind="error">
              {serverError}
            </FormAlert>
          ) : null}
          <p className="mb-5 text-navy-700">הקלידו את השם המלא שלכם. מנהל/ת המשתמשים יקבל/תקבל בקשה ויישלח לכם סיסמה זמנית.</p>
          <form onSubmit={onSubmit} noValidate className="space-y-5">
            <Field label="שם מלא" error={errors.fullName?.message}>
              {(p) => <input {...p} {...register('fullName')} className={`${inputClass} text-right`} dir="rtl" autoComplete="username" data-autofocus />}
            </Field>
            <button type="submit" className={buttonClass('primary', 'w-full')} disabled={isSubmitting}>
              <Send aria-hidden="true" className="size-5" />
              {isSubmitting ? 'שולחים…' : 'שליחת בקשה'}
            </button>
          </form>
          <p className="mt-6 text-center">
            <Link to="/login" className="font-medium text-teal-800 underline underline-offset-2 hover:text-teal-950">
              חזרה לכניסה
            </Link>
          </p>
        </>
      )}
    </AuthPageLayout>
  );
}
