/**
 * Helpers for `npm run dev:tunnel` (HTTPS testing on a real phone through a
 * Cloudflare quick tunnel). Kept free of side effects so they can be tested.
 */

/** The public address cloudflared prints, e.g. https://lucky-cat-123.trycloudflare.com */
const TUNNEL_URL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/gi;

/** The site address in cloudflared output (not its own service address api.trycloudflare.com). */
export function findTunnelUrl(output: string): string | null {
  return [...output.matchAll(TUNNEL_URL)].map((m) => m[0]).find((url) => !/^https:\/\/api\./i.test(url)) ?? null;
}

/** What the terminal shows once the tunnel is up (Hebrew, with the QR to scan). */
export function tunnelBanner(url: string, qr: string): string {
  const line = '─'.repeat(62);
  return [
    '',
    line,
    '  📱 בדיקה בטלפון דרך חיבור מאובטח (HTTPS)',
    '',
    `  הכתובת: ${url}`,
    '',
    '  סרקו את הקוד במצלמה של הטלפון (או הקלידו את הכתובת):',
    qr,
    '  • הכתובת משתנה בכל הפעלה. מדבקות QR שמודפסות עכשיו מתאימות רק לבדיקה הזו.',
    '  • כל עוד הפקודה פועלת, האתר נגיש מהאינטרנט (עם התחברות). השתמשו רק בנתוני הדגמה.',
    '  • לסיום: Ctrl+C בחלון הזה.',
    line,
    '',
  ].join('\n');
}
