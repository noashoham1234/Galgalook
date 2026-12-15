import { parseChairQrText } from '@galgalook/shared';
import { CameraOff, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, type WheelchairDetail } from '../../api/index.ts';
import { scanner, ScannerError, type ScannerErrorKind } from '../../adapters/scanner.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { buttonClass } from '../../components/ui.ts';
import { scannerErrorIsFinal, scannerErrorMessages } from '../scan/scannerMessages.ts';

/**
 * "סריקת כיסא" inside the chair picker (phones): reads the label of the chair
 * standing in front of the user and hands back that chair. Whether it may be
 * assigned is decided by the caller (and again by the server).
 */
export function ScanChairDialog({ onFound, onClose }: { onFound: (chair: WheelchairDetail) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // The latest callback, without restarting the camera when the parent re-renders.
  const onFoundRef = useRef(onFound);
  useEffect(() => {
    onFoundRef.current = onFound;
  });
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('מפעילים את המצלמה…');
  const [errorKind, setErrorKind] = useState<ScannerErrorKind | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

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
          if (!ok) setProblem('הקוד שנסרק אינו מדבקת כיסא של Wheelit.');
          return ok;
        },
      })
      .then(async (text) => {
        setStatus('המדבקה נקראה, טוענים את הכיסא…');
        const { id } = await api.findWheelchairByQrToken(parseChairQrText(text)!);
        onFoundRef.current(await api.getWheelchair(id));
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ScannerError) setErrorKind(error.kind);
        else setProblem(error instanceof Error && error.message ? error.message : 'לא ניתן היה לקרוא את המדבקה. נסו שוב.');
      });
    return () => controller.abort();
  }, [attempt]);

  const retry = () => {
    setErrorKind(null);
    setProblem(null);
    setStatus('מפעילים את המצלמה…');
    setAttempt((n) => n + 1);
  };

  return (
    <Modal open onClose={onClose} title="סריקת כיסא">
      <ModalBody className="space-y-3 pt-1">
        <div className={errorKind ? 'hidden' : 'relative mx-auto aspect-square w-full overflow-hidden rounded-xl bg-navy-950'}>
          <video
            ref={videoRef}
            className="size-full object-cover"
            muted
            playsInline
            aria-label="תמונת המצלמה"
            onPlaying={() => setStatus('מכוונים את המצלמה אל מדבקת הברקוד שעל הכיסא.')}
          />
          <span aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-white/80" />
        </div>
        {errorKind ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-4 text-center">
            <CameraOff aria-hidden="true" className="size-10 text-navy-400" />
            <p className="text-navy-800">{scannerErrorMessages[errorKind].replace('למטה', 'בשדה החיפוש')}</p>
          </div>
        ) : (
          <p role="status" aria-live="polite" className="text-center text-navy-800">
            {status}
          </p>
        )}
        {problem ? (
          <p role="alert" className="rounded-lg bg-amber-50 p-3 text-center text-amber-900 ring-1 ring-amber-200">
            {problem}
          </p>
        ) : null}
        </ModalBody>
        <ModalFooter>
          {(errorKind && !scannerErrorIsFinal(errorKind)) || (problem && !errorKind) ? (
            <button type="button" className={buttonClass('secondary')} onClick={retry}>
              <RotateCcw aria-hidden="true" className="size-5" />
              סריקה חוזרת
            </button>
          ) : null}
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            סגירה
          </button>
        </ModalFooter>
    </Modal>
  );
}
