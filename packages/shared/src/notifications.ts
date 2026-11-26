import { z } from 'zod';

/**
 * In-app notifications (the bell in the top bar). First kind (2026-11-26):
 * "שכחתי סיסמה" requests, sent to every user who manages users. Phase 4 adds
 * chair-request notifications.
 */
export type NotificationKind = 'password_reset_request';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  createdAt: string;
  readAt: string | null;
  /** The user the notification is about (e.g. who asked for a new password). */
  subject: { id: string; fullName: string } | null;
}

export interface NotificationsResponse {
  /** Newest first (at most 30). */
  items: AppNotification[];
  unread: number;
}

export function notificationText(n: AppNotification): string {
  switch (n.kind) {
    case 'password_reset_request':
      return `${n.subject?.fullName ?? 'עובד/ת'} ביקש/ה איפוס סיסמה`;
  }
}

// ---------- "שכחתי סיסמה" ----------

export const forgotPasswordSchema = z.object({
  fullName: z.string({ error: 'יש להזין שם מלא' }).trim().min(1, { error: 'יש להזין שם מלא' }).max(100, { error: 'השם ארוך מדי' }),
});

/** Always the same answer – also for a name that does not exist (nothing can be guessed). */
export const FORGOT_PASSWORD_DONE = 'הבקשה נשלחה למנהל/ת. תקבל/י סיסמה זמנית בהודעה.';

/** Error code (409) when a request was already handled by another manager. */
export const REQUEST_ALREADY_HANDLED = 'request_already_handled';

/** "הסיסמה כבר אופסה על ידי מוריה שהם ב-13:42" (time in Israel). */
export function alreadyResetMessage(byFullName: string, at: Date): string {
  const time = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false }).format(at);
  return `הסיסמה כבר אופסה על ידי ${byFullName} ב-${time}`;
}

/** Body of POST /users/:id/reset-password when it comes from a bell request. */
export const resetPasswordRequestSchema = z
  .object({ requestId: z.string().optional() })
  .optional()
  .transform((v) => v ?? {});

/** At most one request per name in this many minutes (more are silently ignored). */
export const PASSWORD_REQUEST_COOLDOWN_MINUTES = 10;
