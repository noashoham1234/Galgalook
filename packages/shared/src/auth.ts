import { z } from 'zod';

/** The three final roles – one per user. */
export const USER_ROLES = ['physiotherapist', 'physio_manager', 'management'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Session and lockout rules (approved by the user). */
export const AUTH_RULES = {
  /** Short-lived access token, kept only in memory by the client. */
  accessTokenMinutes: 15,
  /** Wrong passwords before the account waits. */
  maxFailedLogins: 5,
  lockoutMinutes: 5,
  passwordMinLength: 10,
  passwordMaxLength: 200,
  usernameMinLength: 3,
  usernameMaxLength: 32,
} as const;

/**
 * Usernames: Hebrew and English letters, digits, ".", "-", "_".
 * Stored normalized (Unicode NFC, trimmed, lower-case) so "Dana" and "dana" are the same user.
 */
export const USERNAME_PATTERN = /^[A-Za-zא-ת0-9._-]+$/;

export function normalizeUsername(username: string): string {
  return username.normalize('NFC').trim().toLowerCase();
}

export const usernameSchema = z
  .string({ error: 'יש להזין שם משתמש' })
  .transform(normalizeUsername)
  .pipe(
    z
      .string()
      .min(AUTH_RULES.usernameMinLength, { error: `שם המשתמש צריך להכיל לפחות ${AUTH_RULES.usernameMinLength} תווים` })
      .max(AUTH_RULES.usernameMaxLength, { error: `שם המשתמש יכול להכיל עד ${AUTH_RULES.usernameMaxLength} תווים` })
      .regex(USERNAME_PATTERN, { error: 'שם המשתמש יכול להכיל אותיות בעברית או באנגלית, ספרות, נקודה, מקף וקו תחתון' }),
  );

export const passwordSchema = z
  .string({ error: 'יש להזין סיסמה' })
  .min(AUTH_RULES.passwordMinLength, { error: `הסיסמה צריכה להכיל לפחות ${AUTH_RULES.passwordMinLength} תווים` })
  .max(AUTH_RULES.passwordMaxLength, { error: `הסיסמה יכולה להכיל עד ${AUTH_RULES.passwordMaxLength} תווים` });

export const fullNameSchema = z
  .string({ error: 'יש להזין שם מלא' })
  .trim()
  .min(2, { error: 'יש להזין שם מלא' })
  .max(80, { error: 'השם יכול להכיל עד 80 תווים' });

/** Login form: only checks that both fields were filled (format is not revealed). */
export const loginSchema = z.object({
  username: z.string({ error: 'יש להזין שם משתמש' }).trim().min(1, { error: 'יש להזין שם משתמש' }),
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
  username: usernameSchema,
  password: passwordSchema,
});
export type FirstAdminInput = z.input<typeof firstAdminSchema>;

/** The logged-in user as returned by the API. */
export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  /** true after an administrator set a temporary password. */
  mustChangePassword: boolean;
}

export interface AuthTokenResponse {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: AuthUser;
  /** Only for native apps (header X-GalgaLook-Client: native). Browsers get an httpOnly cookie instead. */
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
}

/** Header every client sends; also blocks cross-site form posts (CSRF) on cookie endpoints. */
export const CLIENT_HEADER = 'x-galgalook-client';
export type ClientKind = 'web' | 'native';
