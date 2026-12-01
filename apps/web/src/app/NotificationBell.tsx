import { notificationText, REQUEST_ALREADY_HANDLED, type AppNotification, type TemporaryPasswordResponse } from '@galgalook/shared';
import { Accessibility, Bell, ClipboardList, KeyRound } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../api/http.ts';
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications, useRefreshNotifications } from '../api/notifications.ts';
import { useResetPassword } from '../api/users.ts';
import { ConfirmDialog } from '../components/Modal.tsx';
import { useToast } from '../components/toast-context.ts';
import { TemporaryPasswordDialog } from '../pages/admin/UserDialogs.tsx';
import { useCan } from '../auth/useCan.ts';
import { buttonClass } from '../components/ui.ts';
import { formatDateTime } from '../lib/format.ts';

/**
 * The bell in the top bar – for EVERY user since Phase 4d: "שכחתי סיסמה"
 * requests (whoever manages users), chair-request status changes (the
 * requester) and "כיסא מתאים התפנה" (the requester + physio managers).
 * A counter of unread notifications; the list opens below.
 */
export function NotificationBell() {
  const canManageUsers = useCan('users.manage');
  const notifications = useNotifications(true);
  const navigate = useNavigate();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const reset = useResetPassword();
  const refresh = useRefreshNotifications();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  /** The reset is done right here (also on a phone, where user management is not shown). */
  const [confirming, setConfirming] = useState<AppNotification | null>(null);
  const [result, setResult] = useState<TemporaryPasswordResponse | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const unread = notifications.data?.unread ?? 0;
  const items = notifications.data?.items ?? [];

  /** A request / chair notification opens its page (and counts as read). */
  const openTarget = (n: AppNotification, to: string) => {
    if (!n.readAt) markRead.mutate(n.id);
    setOpen(false);
    navigate(to);
  };
  const openReset = (n: AppNotification) => {
    if (!n.readAt) markRead.mutate(n.id);
    setOpen(false);
    setConfirming(n);
  };
  const doReset = async () => {
    const n = confirming;
    setConfirming(null);
    if (!n?.subject) return;
    try {
      setResult(await reset.mutateAsync({ id: n.subject.id, requestId: n.id }));
      // The server marks the request handled for every manager.
      void refresh();
    } catch (error) {
      // Another manager was quicker: "הסיסמה כבר אופסה על ידי … ב-…" – nothing is reset again.
      if (error instanceof ApiError && error.code === REQUEST_ALREADY_HANDLED) toast.show(error.message, 'info');
      else toast.show(error instanceof ApiError ? error.message : 'האיפוס נכשל. נסו שוב.', 'error');
      void refresh();
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unread > 0 ? `התראות, ${unread} חדשות` : 'התראות'}
        className="relative flex size-11 items-center justify-center rounded-lg text-navy-800 hover:bg-navy-50"
      >
        <Bell aria-hidden="true" className="size-6" />
        {unread > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -end-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-bold text-white"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          id={panelId}
          role="region"
          aria-label="התראות"
          // Phones: the full width under the top bar; computers: a box under the bell.
          // dir="ltr" + an RTL inner box: the scroll bar is on the right, like the page's.
          dir="ltr"
          className="fixed inset-x-2 top-[calc(4.25rem+env(safe-area-inset-top))] z-50 max-h-[75dvh] overflow-y-auto rounded-xl border border-navy-100 bg-white p-4 shadow-lg sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-96"
        >
          <div dir="rtl">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="font-bold text-navy-950">התראות</p>
            {unread > 0 ? (
              <button type="button" className="text-sm text-teal-800 underline underline-offset-2" onClick={() => markAll.mutate()}>
                סימון הכול כנקרא
              </button>
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="py-4 text-center text-navy-600">אין התראות.</p>
          ) : (
            <ul className="divide-y divide-navy-100">
              {items.map((n) => (
                <li key={n.id} className={`space-y-2 py-3 ${n.readAt ? 'opacity-70' : ''}`}>
                  <p className={n.readAt ? 'text-navy-700' : 'font-semibold text-navy-950'}>
                    {n.readAt ? null : <span className="sr-only">חדש: </span>}
                    {notificationText(n)}
                  </p>
                  <p className="text-sm text-navy-600">
                    <span className="ltr-nums">{formatDateTime(n.createdAt)}</span>
                  </p>
                  {n.kind === 'matching_chair' && n.chair ? (
                    <button
                      type="button"
                      className={buttonClass(n.readAt || !n.chair.stillAvailable ? 'secondary' : 'primary', 'w-full sm:w-auto')}
                      onClick={() => openTarget(n, `/wheelchairs/${n.chair!.id}`)}
                    >
                      <Accessibility aria-hidden="true" className="size-5" />
                      לדף הכיסא
                    </button>
                  ) : null}
                  {n.kind === 'chair_request_status' ? (
                    <button type="button" className={buttonClass('secondary', 'w-full sm:w-auto')} onClick={() => openTarget(n, '/requests')}>
                      <ClipboardList aria-hidden="true" className="size-5" />
                      לבקשות
                    </button>
                  ) : null}
                  {n.kind === 'password_reset_request' && n.subject && canManageUsers ? (
                    <button type="button" className={buttonClass(n.readAt ? 'secondary' : 'primary', 'w-full sm:w-auto')} onClick={() => openReset(n)}>
                      <KeyRound aria-hidden="true" className="size-5" />
                      איפוס סיסמה
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          </div>
        </div>
      ) : null}
      <ConfirmDialog
        open={Boolean(confirming)}
        title={`איפוס הסיסמה של ${confirming?.subject?.fullName ?? ''}`}
        message="תיווצר סיסמה זמנית, ובכניסה הבאה העובד/ת יתבקש/תתבקש לבחור סיסמה חדשה. כל החיבורים הקיימים שלו/ה יסתיימו."
        confirmLabel="איפוס הסיסמה"
        onConfirm={() => void doReset()}
        onCancel={() => setConfirming(null)}
      />
      <TemporaryPasswordDialog result={result} kind="reset" onClose={() => setResult(null)} />
    </div>
  );
}
