import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { LoginRateLimiter } from '../auth/login-rate-limiter.ts';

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
 * Requests per IP address per minute (in memory, one API instance – like the login limit).
 * A normal day of work is far below the general limit; it stops a runaway script or an attack.
 */
export function rateLimits(options: { perMinute: number; heavyPerMinute: number; now?: () => number }) {
  const general = new LoginRateLimiter(options.perMinute, 60_000, options.now);
  const heavy = new LoginRateLimiter(options.heavyPerMinute, 60_000, options.now);
  return (req: Request, res: Response, next: NextFunction) => {
    // The health check is for monitoring: never limited.
    if (req.path.endsWith('/health')) return next();
    const key = req.ip ?? 'unknown';
    let wait = general.hit(key);
    if (!wait && req.method !== 'GET' && HEAVY_PATHS.some((p) => p.test(req.path))) wait = heavy.hit(key);
    if (!wait) return next();
    res.setHeader('Retry-After', String(wait));
    res.status(429).json({ statusCode: 429, message: RATE_LIMIT_MESSAGE });
  };
}
