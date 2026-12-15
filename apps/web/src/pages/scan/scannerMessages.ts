import type { ScannerErrorKind } from '../../adapters/scanner.ts';

/** Hebrew explanations for the camera problems the adapter reports. */
export const scannerErrorMessages: Record<ScannerErrorKind, string> = {
  insecure: 'המצלמה זמינה רק בכתובת מאובטחת (שמתחילה ב-https). בינתיים אפשר להקליד את קוד הכיסא למטה.',
  unsupported: 'הדפדפן הזה לא תומך בסריקה במצלמה. אפשר להקליד את קוד הכיסא למטה, או לפתוח את Wheelit בדפדפן Chrome או Safari.',
  permission: 'לא ניתנה הרשאה להשתמש במצלמה. יש לאשר גישה למצלמה בהגדרות הדפדפן, ואז ללחוץ "ניסיון חוזר".',
  'no-camera': 'לא נמצאה מצלמה במכשיר הזה. אפשר להקליד את קוד הכיסא למטה.',
  'camera-busy': 'המצלמה תפוסה על ידי אפליקציה אחרת. סגרו אותה ולחצו "ניסיון חוזר".',
  failed: 'לא ניתן היה להפעיל את הסריקה. לחצו "ניסיון חוזר".',
};

/** Camera problems that "ניסיון חוזר" cannot fix. */
export const scannerErrorIsFinal = (kind: ScannerErrorKind) => kind === 'insecure' || kind === 'unsupported' || kind === 'no-camera';
