import { z } from 'zod';

/**
 * The roles – one per user. `management` is shown as "מנהל/ת מוסד" since 2026-12-17 (the value stays, so existing
 * users keep it); `senior_management` ("הנהלה בכירה") only looks at the dashboard and the reports, never at a patient.
 */
export const USER_ROLES = ['physiotherapist', 'physio_manager', 'management', 'senior_management'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Session and lockout rules (approved by the user). */
export const AUTH_RULES = {
  /** Short-lived access token, kept only in memory by the client. */
  accessTokenMinutes: 15,
  /**
   * Wrong passwords per USER (user request 2026-12-14): 5 within 15 minutes → that user alone waits
   * 15 minutes. A successful login clears the count.
   */
  maxFailedLogins: 5,
  failedLoginWindowMinutes: 15,
  lockoutMinutes: 15,
  passwordMinLength: 10,
  passwordMaxLength: 200,
  fullNameMinLength: 2,
  fullNameMaxLength: 60,
} as const;

/**
 * A user logs in with their FULL NAME (decided 2026-11-25: one field, "שם מלא").
 * Spaces at the ends and repeated spaces do not matter, nor English upper/lower case.
 */
export function cleanFullName(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ');
}

/** The login key stored for a user (unique): the cleaned full name in lower case. */
export function normalizeLoginName(name: string): string {
  return cleanFullName(name).toLowerCase();
}

/** Hebrew or English letters, digits, spaces, hyphen, dot and apostrophes (גרש). */
export const FULL_NAME_PATTERN = /^[\p{L}\p{M}0-9 '"׳״.-]+$/u;

/** Shown when another user already has this name (409). */
export const DUPLICATE_USER_NAME_MESSAGE = 'כבר קיים/ת עובד/ת בשם הזה. כדי להבדיל, הוסיפו אות או מספר (למשל "נועה שהם 2").';

export const passwordSchema = z
  .string({ error: 'יש להזין סיסמה' })
  .min(AUTH_RULES.passwordMinLength, { error: `הסיסמה צריכה להכיל לפחות ${AUTH_RULES.passwordMinLength} תווים` })
  .max(AUTH_RULES.passwordMaxLength, { error: `הסיסמה יכולה להכיל עד ${AUTH_RULES.passwordMaxLength} תווים` });

/** A user's full name – also the name used to log in. Stored cleaned (see cleanFullName). */
export const fullNameSchema = z
  .string({ error: 'יש להזין שם מלא' })
  .transform(cleanFullName)
  .pipe(
    z
      .string()
      .min(AUTH_RULES.fullNameMinLength, { error: 'יש להזין שם מלא' })
      .max(AUTH_RULES.fullNameMaxLength, { error: `השם יכול להכיל עד ${AUTH_RULES.fullNameMaxLength} תווים` })
      .regex(FULL_NAME_PATTERN, { error: 'השם יכול להכיל אותיות בעברית או באנגלית, ספרות, רווחים, מקף, נקודה וגרש' }),
  );

/** Login form: only checks that both fields were filled (format is not revealed). */
export const loginSchema = z.object({
  fullName: z.string({ error: 'יש להזין שם מלא' }).trim().min(1, { error: 'יש להזין שם מלא' }),
  password: z.string({ error: 'יש להזין סיסמה' }).min(1, { error: 'יש להזין סיסמה' }),
  /**
   * "זכור אותי במכשיר הזה": the session lasts REMEMBER_ME_DAYS (default 14) and is
   * extended on every use. Otherwise it ends SESSION_HOURS (default 12) after login.
   */
  rememberMe: z.boolean().default(false),
});
export type LoginInput = z.input<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string({ error: 'יש להזין את הסיסמה הנוכחית' }).min(1, { error: 'יש להזין את הסיסמה הנוכחית' }),
    newPassword: passwordSchema,
    confirmPassword: z.string({ error: 'יש להקליד שוב את הסיסמה החדשה' }),
  })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ['confirmPassword'], error: 'הסיסמאות אינן זהות' })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ['newPassword'],
    error: 'הסיסמה החדשה צריכה להיות שונה מהנוכחית',
  });
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

/** First user (physio manager), created by `npm run setup:first-admin`. */
export const firstAdminSchema = z.object({
  fullName: fullNameSchema,
  password: passwordSchema,
});
export type FirstAdminInput = z.input<typeof firstAdminSchema>;

/** The logged-in user as returned by the API. */
export interface AuthUser {
  id: string;
  /** Also the login name. */
  fullName: string;
  role: UserRole;
  /** true after an administrator set a temporary password. */
  mustChangePassword: boolean;
  /** "המחלקות שלי" – what the lists show by default (a preference, not a permission). Empty = all. */
  departmentIds: readonly string[];
}

export interface AuthTokenResponse {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: AuthUser;
  /** Only for native apps (header x-galgalook-client: native). Browsers get an httpOnly cookie instead. */
  refreshToken?: string;
}

/** Session lengths configured on the server (GET /auth/settings). */
export interface AuthSettings {
  sessionHours: number;
  rememberMeDays: number;
  /** The data is fictional (development / demo): show the "נתוני הדגמה" badge. */
  demoMode: boolean;
  /**
   * Fixed site address printed in QR labels (server setting PUBLIC_APP_URL),
   * e.g. "https://galgalook.example.org". null → the web app uses its own address.
   */
  publicAppUrl: string | null;
  /** "צילום קבלה" (5c) is on: the server has a receipt reader (an Anthropic API key). Only the yes / no – never the key. */
  receiptReading: boolean;
}

/** Header every client sends; also blocks cross-site form posts (CSRF) on cookie endpoints. */
export const CLIENT_HEADER = 'x-galgalook-client';
export type ClientKind = 'web' | 'native';
