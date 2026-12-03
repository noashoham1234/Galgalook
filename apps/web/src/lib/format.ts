import { ageInYears } from '@galgalook/shared';
import { common } from '../i18n/he.ts';

const TIME_ZONE = 'Asia/Jerusalem';

function parts(value: string | Date, options: Intl.DateTimeFormatOptions) {
  const date = typeof value === 'string' ? new Date(value) : value;
  const map: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, ...options }).formatToParts(date)) {
    map[p.type] = p.value;
  }
  return map;
}

/** "2026-11-20" -> "20/11/2026" (Israeli day-first order). */
export function formatDate(value: string | Date): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-');
    return `${d}/${m}/${y}`;
  }
  const p = parts(value, { day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${p.day}/${p.month}/${p.year}`;
}

/** "20/11/2026 14:05" */
export function formatDateTime(value: string | Date): string {
  const p = parts(value, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

const rtf = new Intl.RelativeTimeFormat('he', { numeric: 'auto' });

/** "לפני 3 ימים", "אתמול", "לפני שעתיים" */
export function formatRelative(value: string | Date, now: Date = new Date()): string {
  // ICU's Hebrew dual forms come out as "לפני חודשיים (2)"; drop the redundant "(2)".
  return relativeRaw(value, now).replace(/\s*\(\d+\)/, '');
}

function relativeRaw(value: string | Date, now: Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const diffSec = Math.round((date.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 60) return rtf.format(diffSec, 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSec / 86400), 'day');
  if (abs < 86400 * 365) return rtf.format(Math.round(diffSec / (86400 * 30)), 'month');
  return rtf.format(Math.round(diffSec / (86400 * 365)), 'year');
}

export function formatAge(acquisitionDate: string, now?: Date): string {
  return common.years(ageInYears(acquisitionDate, now));
}

/** Today as "YYYY-MM-DD" in Asia/Jerusalem (for date fields). */
export function todayIsoDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
