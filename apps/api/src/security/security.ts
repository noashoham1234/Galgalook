import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { LoginRateLimiter } from '../auth/login-rate-limiter.ts';
import { verifyAccessToken } from '../auth/tokens.ts';

/**
 * Phase 6d – security for every API answer.
 * - Headers (helmet): the API answers JSON only, so nothing may run or be framed from it
 *   (CSP default-src 'none', frame-ancestors 'none'), no referrer, HSTS when served over HTTPS.
 * - `Cache-Control: no-store`: an answer may hold patient names – never kept by a browser or a proxy.
 */
export function securityHeaders(options: { https: boolean }) {
  const headers = helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { 'default-src': ["'none'"], 'frame-ancestors': ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
    // HSTS only means something over HTTPS (production: COOKIE_SECURE=true); never on the local http dev server.
    strictTransportSecurity: options.https ? { maxAge: 31_536_000, includeSubDomains: true } : false,
  });
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    headers(req, res, next);
  };
}

/** Heavy actions (building a PDF or an Excel file, reading a document with AI): a tighter limit. */
export const HEAVY_PATHS = [/\/reports\/(pdf|excel)$/, /\/receipt-scans$/, /\/wheelchair-imports$/];

export const RATE_LIMIT_MESSAGE = 'יותר מדי בקשות בזמן קצר. נסו שוב בעוד רגע.';

/**
 * Who a request is counted against (user request 2026-12-13): every phone and computer of the
 * institution may reach the internet through ONE address, so after login the count is per USER
 * (the user id inside a valid, signed access token – it cannot be forged); without one (login,
 * "שכחתי סיסמה", refresh, a bad token) per IP address, as before.
 */
export async function rateLimitKey(req: Request, secret: string): Promise<string> {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  // Any failure reading the token counts the request by its address – never a request left without an answer.
  const claims = token ? await verifyAccessToken(token, secret).catch(() => null) : null;
  return claims ? `user:${claims.userId}` : `ip:${req.ip ?? 'unknown'}`;
}

/**
 * Requests per minute (in memory, one API instance – like the login limit): per user after
 * login, per IP address before it. A normal day of work is far below the general limit; it stops
 * a runaway script or an attack.
 */
export function rateLimits(options: { perMinute: number; heavyPerMinute: number; secret: string; now?: () => number }) {
  const general = new LoginRateLimiter(options.perMinute, 60_000, options.now);
  const heavy = new LoginRateLimiter(options.heavyPerMinute, 60_000, options.now);
  return async (req: Request, res: Response, next: NextFunction) => {
    // The health check is for monitoring: never limited.
    if (req.path.endsWith('/health')) return next();
    let key: string;
    try {
      key = await rateLimitKey(req, options.secret);
    } catch {
      key = `ip:${req.ip ?? 'unknown'}`;
    }
    let wait = general.hit(key);
    if (!wait && req.method !== 'GET' && HEAVY_PATHS.some((p) => p.test(req.path))) wait = heavy.hit(key);
    if (!wait) return next();
    res.setHeader('Retry-After', String(wait));
    res.status(429).json({ statusCode: 429, message: RATE_LIMIT_MESSAGE });
  };
}
