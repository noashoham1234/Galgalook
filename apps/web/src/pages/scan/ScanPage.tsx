import { parseChairQrText } from '@galgalook/shared';
import { CameraOff, Keyboard, RotateCcw, ScanLine } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { scanner, ScannerError, type ScannerErrorKind } from '../../adapters/scanner.ts';
import { Field } from '../../components/Field.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { buttonClass, cardClass, inputClass } from '../../components/ui.ts';

/** Hebrew explanations for the camera problems the adapter reports. */
const scannerErrorMessages: Record<ScannerErrorKind, string> = {
  insecure: 'המצלמה זמינה רק בכתובת מאובטחת (שמתחילה ב-https). בינתיים אפשר להקליד את קוד הכיסא למטה.',
  unsupported: 'הדפדפן הזה לא תומך בסריקה במצלמה. אפשר להקליד את קוד הכיסא למטה, או לפתוח את גלגלוק בדפדפן Chrome או Safari.',
  permission: 'לא ניתנה הרשאה להשתמש במצלמה. יש לאשר גישה למצלמה בהגדרות הדפדפן, ואז ללחוץ "ניסיון חוזר".',
  'no-camera': 'לא נמצאה מצלמה במכשיר הזה. אפשר להקליד את קוד הכיסא למטה.',
  'camera-busy': 'המצלמה תפוסה על ידי אפליקציה אחרת. סגרו אותה ולחצו "ניסיון חוזר".',
  failed: 'לא ניתן היה להפעיל את הסריקה. לחצו "ניסיון חוזר".',
};

type ScanState = 'starting' | 'scanning' | 'found' | 'error';

/**
 * Camera scanning is for phones and tablets (decided 2026-11-25): a touch
 * screen or a narrow screen. A computer gets only the chair-code search.
 */
function isScanningDevice(): boolean {
  return window.matchMedia('(pointer: coarse)').matches || !window.matchMedia('(min-width: 64rem)').matches;
}

/**
 * "סריקת QR": on a phone the camera reads a chair label and opens the chair
 * page (through /c/<token>); a QR that is not a GalgaLook label is ignored
 * with a note. The chair code can always be typed instead.
 */
export function ScanPage() {
  const [camera] = useState(isScanningDevice);
  if (!camera) {
    return (
      <>
        <PageHeader title="חיפוש כיסא לפי קוד" description="סריקה במצלמה זמינה בטלפון. במחשב מחפשים את הכיסא לפי קוד הכיסא." />
        <div className="max-w-xl">
          <CodeSearch title="חיפוש לפי קוד כיסא" />
        </div>
      </>
    );
  }
  return <CameraScan />;
}

function CameraScan() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ScanState>('starting');
  const [errorKind, setErrorKind] = useState<ScannerErrorKind | null>(null);
  const [foreignCode, setForeignCode] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const controller = new AbortController();
    scanner
      .scan({
        video,
        signal: controller.signal,
        accept: (text) => {
          const ok = parseChairQrText(text) !== null;
          if (!ok) setForeignCode(true);
          return ok;
        },
      })
      .then((text) => {
        setState('found');
        navigate(`/c/${parseChairQrText(text)}`);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setErrorKind(error instanceof ScannerError ? error.kind : 'failed');
        setState('error');
      });
    return () => controller.abort();
  }, [attempt, navigate]);

  const retry = () => {
    setErrorKind(null);
    setForeignCode(false);
    setState('starting');
    setAttempt((n) => n + 1);
  };

  const status =
    state === 'starting'
      ? 'מפעילים את המצלמה…'
      : state === 'found'
        ? 'המדבקה נקראה, פותחים את הכיסא…'
        : state === 'scanning'
          ? 'מכוונים את המצלמה אל מדבקת ה-QR שעל הכיסא.'
          : '';

  return (
    <>
      <PageHeader title="סריקת QR" description="סריקת המדבקה שעל הכיסא פותחת את דף הכיסא." />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby="scan-camera-title">
          <h2 id="scan-camera-title" className="mb-3 flex items-center gap-2 text-lg font-bold text-navy-950">
            <ScanLine aria-hidden="true" className="size-5 text-teal-700" />
            מצלמה
          </h2>
          <div className={state === 'error' ? 'hidden' : 'relative mx-auto aspect-square w-full max-w-md overflow-hidden rounded-xl bg-navy-950'}>
            <video
              ref={videoRef}
              className="size-full object-cover"
              muted
              playsInline
              aria-label="תמונת המצלמה"
              onPlaying={() => setState((s) => (s === 'starting' ? 'scanning' : s))}
            />
            <span aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-white/80 shadow-[0_0_0_100vmax_rgba(0,0,0,0.35)]" />
          </div>
          <p role="status" aria-live="polite" className="mt-3 text-center text-navy-800">
            {status}
          </p>
          {foreignCode && state === 'scanning' ? (
            <p role="alert" className="mt-2 rounded-lg bg-amber-50 p-3 text-center text-amber-900 ring-1 ring-amber-200">
              הקוד שנסרק אינו מדבקת כיסא של גלגלוק.
            </p>
          ) : null}
          {state === 'error' && errorKind ? (
            <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
              <CameraOff aria-hidden="true" className="size-10 text-navy-400" />
              <p className="max-w-md text-navy-800">{scannerErrorMessages[errorKind]}</p>
              {errorKind !== 'insecure' && errorKind !== 'unsupported' && errorKind !== 'no-camera' ? (
                <button type="button" className={buttonClass('secondary')} onClick={retry}>
                  <RotateCcw aria-hidden="true" className="size-5" />
                  ניסיון חוזר
                </button>
              ) : null}
            </div>
          ) : null}
        </section>

        <CodeSearch title="אין מדבקה או שהסריקה לא מצליחה?" />
      </div>
    </>
  );
}

/** Typing the chair code instead of scanning → the chair list search. */
function CodeSearch({ title }: { title: string }) {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const openByCode = (event: FormEvent) => {
    event.preventDefault();
    const value = code.trim();
    if (value) navigate(`/wheelchairs?q=${encodeURIComponent(value)}`);
  };
  return (
    <section className={`${cardClass} p-4 sm:p-6`} aria-labelledby="scan-code-title">
      <h2 id="scan-code-title" className="mb-3 flex items-center gap-2 text-lg font-bold text-navy-950">
        <Keyboard aria-hidden="true" className="size-5 text-teal-700" />
        {title}
      </h2>
      <form onSubmit={openByCode} className="flex flex-col gap-4">
        <Field label="קוד כיסא" hint='למשל WC-000005, או רק המספר "5"'>
          {(props) => (
            <input
              {...props}
              className={`${inputClass} ltr-nums`}
              inputMode="text"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          )}
        </Field>
        <button type="submit" className={buttonClass('primary', 'self-start')}>
          חיפוש הכיסא
        </button>
      </form>
      <p className="mt-6 text-sm text-navy-600">
        מדבקת QR מכילה רק קישור לדף הכיסא, בלי פרטי מטופל. פרטי הכיסא מוצגים רק למשתמשים מחוברים.
      </p>
    </section>
  );
}
