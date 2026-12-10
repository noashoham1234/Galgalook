import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useToast } from '../components/toast-context.ts';
import { useIsPhone } from '../lib/device.ts';

export const DESKTOP_ONLY_MESSAGE = 'המסך הזה זמין רק במחשב.';

/**
 * Shows its content on computers only; a phone is sent to `fallback` with a
 * short note (`quiet`: without it – the dashboard, the default first screen).
 */
export function DesktopOnly({ fallback, quiet = false, children }: { fallback: string; quiet?: boolean; children: ReactNode }) {
  const phone = useIsPhone();
  const navigate = useNavigate();
  const toast = useToast();
  useEffect(() => {
    if (!phone) return;
    if (!quiet) toast.show(DESKTOP_ONLY_MESSAGE, 'info');
    navigate(fallback, { replace: true });
  }, [phone, quiet, fallback, navigate, toast]);
  return phone ? null : <>{children}</>;
}
