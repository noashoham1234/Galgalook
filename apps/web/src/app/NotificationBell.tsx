import { notificationText, type AppNotification } from '@galgalook/shared';
import { Bell, KeyRound } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from '../api/notifications.ts';
import { useCan } from '../auth/useCan.ts';
import { buttonClass } from '../components/ui.ts';
import { formatDateTime } from '../lib/format.ts';

/**
 * The bell in the top bar (2026-11-26: "שכחתי סיסמה" requests for whoever
 * manages users). A counter of unread notifications; the list opens below.
 */
export function NotificationBell() {
  const canManageUsers = useCan('users.manage');
  const notifications = useNotifications(canManageUsers);
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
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

  if (!canManageUsers) return null;
  const unread = notifications.data?.unread ?? 0;
  const items = notifications.data?.items ?? [];

  const openReset = (n: AppNotification) => {
    if (!n.readAt) markRead.mutate(n.id);
    setOpen(false);
    if (n.subject) navigate(`/admin/users?reset=${encodeURIComponent(n.subject.id)}`);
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
          className="absolute end-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-navy-100 bg-white p-3 shadow-lg"
        >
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
            <ul className="max-h-96 divide-y divide-navy-100 overflow-y-auto">
              {items.map((n) => (
                <li key={n.id} className={`space-y-2 py-3 ${n.readAt ? 'opacity-70' : ''}`}>
                  <p className={n.readAt ? 'text-navy-700' : 'font-semibold text-navy-950'}>
                    {n.readAt ? null : <span className="sr-only">חדש: </span>}
                    {notificationText(n)}
                  </p>
                  <p className="ltr-nums text-start text-xs text-navy-500">{formatDateTime(n.createdAt)}</p>
                  {n.kind === 'password_reset_request' && n.subject ? (
                    <button type="button" className={buttonClass('secondary', 'min-h-9 text-sm')} onClick={() => openReset(n)}>
                      <KeyRound aria-hidden="true" className="size-4" />
                      איפוס סיסמה
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
