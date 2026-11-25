import { z } from 'zod';

/**
 * QR codes on chair labels (Phase 3).
 *
 * A label encodes a link `https://<site>/c/<token>`. The token is random and
 * unguessable, separate from the chair's UUID and chair code, and carries no
 * patient data. A physio manager can replace it ("החלפת קוד QR"), which makes
 * the old label stop working.
 */

/** Path prefix of the link in the QR code (the web route `/c/:token`). */
export const QR_LINK_PATH = '/c/';

/**
 * Token format: URL-safe base64 characters. New tokens are 22 characters
 * (16 random bytes); the pattern accepts 16–64 so the length can grow later.
 */
export const QR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

export function isQrToken(value: string): boolean {
  return QR_TOKEN_PATTERN.test(value);
}

/** The link printed in a chair's QR code. `baseUrl` is the site address, e.g. "https://galgalook.example.org". */
export function chairQrLink(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${QR_LINK_PATH}${token}`;
}

/**
 * Reads the chair token from scanned text: a GalgaLook link from ANY address
 * (labels printed on a test address still work in the in-app scanner), a
 * path "/c/<token>", or the bare token. Returns null for anything else.
 */
export function parseChairQrText(text: string): string | null {
  const value = text.trim();
  if (isQrToken(value)) return value;
  let path = value;
  try {
    path = new URL(value).pathname;
  } catch {
    // Not an absolute URL – may still be a path.
  }
  const match = /\/c\/([^/?#]+)\/?$/.exec(path);
  const token = match?.[1] ? decodeURIComponent(match[1]) : null;
  return token && isQrToken(token) ? token : null;
}

/** Shown when a scanned or opened token belongs to no chair. */
export const QR_NOT_FOUND_MESSAGE = 'המדבקה לא מזוהה. ייתכן שהוחלפה במדבקה חדשה, או שהקוד אינו של גלגלוק.';

/** Answer of GET /wheelchairs/by-qr/:token – only the id, nothing about the patient. */
export interface QrLookupResult {
  id: string;
}

/** Answer of POST /wheelchairs/:id/rotate-qr. */
export interface QrRotateResult {
  qrToken: string;
}

/** At most this many chairs per label print. */
export const MAX_LABELS_PER_PRINT = 500;

/** Body of POST /wheelchairs/qr-labels: the chairs to print, by id. */
export const qrLabelsRequestSchema = z.object({
  ids: z
    .array(z.string(), { error: 'יש לבחור כיסאות להדפסה' })
    .min(1, 'יש לבחור כיסאות להדפסה')
    .max(MAX_LABELS_PER_PRINT, `אפשר להדפיס עד ${MAX_LABELS_PER_PRINT} מדבקות בפעם אחת`),
});

/** What a QR label needs: the chair code and the token for its link. */
export interface QrLabelChair {
  id: string;
  assetCode: string;
  qrToken: string;
}
