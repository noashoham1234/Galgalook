import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useToast } from '../components/toast-context.ts';
import { useAuth } from '../auth/useAuth.ts';
import { useIsPhone } from '../lib/device.ts';
import { homePathFor, PHONE_HOME } from './navigation.ts';

export const DESKTOP_ONLY_MESSAGE = 'המסך הזה זמין רק במחשב.';

/**
 * Shows its content on computers only; a phone is sent to `fallback` with a
 * short note (`quiet`: without it – the dashboard, the default first screen).
 */
export function DesktopOnly({ fallback, quiet = false, children }: { fallback: string; quiet?: boolean; children: ReactNode }) {
  const phone = useIsPhone();
  const navigate = useNavigate();
  const auth = useAuth();
  // "מחלקות" is not every role's place (2026-12-17): the management roles go to their own first screen.
  const target = fallback === PHONE_HOME ? homePathFor(auth.status === 'authenticated' ? auth.user.role : null) : fallback;
  const toast = useToast();
  useEffect(() => {
    if (!phone) return;
    if (!quiet) toast.show(DESKTOP_ONLY_MESSAGE, 'info');
    navigate(target, { replace: true });
  }, [phone, quiet, target, navigate, toast]);
  return phone ? null : <>{children}</>;
}
