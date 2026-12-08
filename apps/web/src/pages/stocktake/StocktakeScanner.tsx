import { CameraOff, RotateCcw } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { scanner, ScannerError, type ScannerErrorKind } from '../../adapters/scanner.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { buttonClass } from '../../components/ui.ts';
import { scannerErrorIsFinal, scannerErrorMessages } from '../scan/scannerMessages.ts';

/** The same barcode read again within this time is skipped (the camera sees it many times a second). */
const REPEAT_MS = 3000;

/**
 * Scanning in a stocktake (Phase 5d, phones): the camera keeps reading one barcode after the other;
 * every reading goes to `onText`, whose answer ("WC-5 – נמצא במקום") is listed under the picture.
 * Any barcode is passed on – one that is not a chair label is kept as "ברקוד לא מוכר".
 */
export function StocktakeScanner({
  title,
  onText,
  onClose,
  header,
}: {
  title: string;
  onText: (text: string) => Promise<string>;
  onClose: () => void;
  /** Above the camera: "סופרים עכשיו: …" with "החלפת מקום" (whole-institution stocktake, 2026-12-08). */
  header?: ReactNode;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  });
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('מפעילים את המצלמה…');
  const [errorKind, setErrorKind] = useState<ScannerErrorKind | null>(null);
  const [lines, setLines] = useState<Array<{ key: number; text: string }>>([]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const controller = new AbortController();
    let last = '';
    let lastAt = 0;
    let key = 0;
    void (async () => {
      while (!controller.signal.aborted) {
        try {
          const text = await scanner.scan({ video, signal: controller.signal, accept: (t) => t !== last || Date.now() - lastAt > REPEAT_MS });
          last = text;
          lastAt = Date.now();
          let line: string;
          try {
            line = await onTextRef.current(text);
          } catch (e) {
            line = e instanceof Error && e.message ? e.message : 'הספירה לא נשמרה. נסו שוב.';
          }
          if (controller.signal.aborted) return;
          key += 1;
          setLines((ls) => [{ key, text: line }, ...ls].slice(0, 8));
          if (navigator.vibrate) navigator.vibrate(60);
        } catch (error) {
          if (controller.signal.aborted) return;
          if (error instanceof ScannerError) setErrorKind(error.kind);
          return;
        }
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  return (
    <Modal open onClose={onClose} title={title}>
      <ModalBody className="space-y-3 pt-1">
        {header}
        <div className={errorKind ? 'hidden' : 'relative mx-auto aspect-square w-full overflow-hidden rounded-xl bg-navy-950'}>
          <video
            ref={videoRef}
            className="size-full object-cover"
            muted
            playsInline
            aria-label="תמונת המצלמה"
            onPlaying={() => setStatus('מכוונים את המצלמה אל הברקוד, כיסא אחרי כיסא.')}
          />
          <span aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-white/80" />
        </div>
        {errorKind ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-4 text-center">
            <CameraOff aria-hidden="true" className="size-10 text-navy-400" />
            <p className="text-navy-800">{scannerErrorMessages[errorKind].replace('למטה', 'בשדה "הוספה לפי קוד כיסא"')}</p>
          </div>
        ) : (
          <p role="status" className="text-center text-navy-800">
            {status}
          </p>
        )}
        <ul aria-live="polite" className="space-y-1" data-scan-results>
          {lines.map((l) => (
            <li key={l.key} className="rounded-lg bg-navy-50 px-3 py-2 font-medium text-navy-950">
              {l.text}
            </li>
          ))}
        </ul>
      </ModalBody>
      <ModalFooter>
        {errorKind && !scannerErrorIsFinal(errorKind) ? (
          <button
            type="button"
            className={buttonClass('secondary')}
            onClick={() => {
              setErrorKind(null);
              setAttempt((n) => n + 1);
            }}
          >
            <RotateCcw aria-hidden="true" className="size-5" />
            ניסיון נוסף
          </button>
        ) : null}
        <button type="button" className={buttonClass('primary')} onClick={onClose}>
          סיום סריקה
        </button>
      </ModalFooter>
    </Modal>
  );
}
