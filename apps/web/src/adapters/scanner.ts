/**
 * QR scanning adapter.
 *
 * Screens use this interface instead of calling camera APIs directly, so a
 * native (Capacitor) scanner can replace the browser one in the future.
 *
 * Browser implementation: the phone camera through getUserMedia (needs HTTPS,
 * or localhost) + a QR reader compiled to WebAssembly (`barcode-detector`,
 * powered by zxing-wasm). The .wasm file is served from this site – never
 * from a public CDN – and is loaded only when the scan screen opens.
 */

export type ScannerErrorKind =
  /** The page is not on HTTPS (the browser blocks the camera). */
  | 'insecure'
  /** This browser has no camera API. */
  | 'unsupported'
  /** The user (or a setting) refused camera access. */
  | 'permission'
  | 'no-camera'
  /** Another app is using the camera. */
  | 'camera-busy'
  | 'failed';

export class ScannerError extends Error {
  readonly kind: ScannerErrorKind;
  constructor(kind: ScannerErrorKind, cause?: unknown) {
    super(`QR scanner: ${kind}`, { cause });
    this.name = 'ScannerError';
    this.kind = kind;
  }
}

export interface ScanOptions {
  /** Where the camera picture is shown (a native scanner may ignore it). */
  video: HTMLVideoElement;
  /** Abort to stop scanning and release the camera. */
  signal: AbortSignal;
  /** Called for every QR code read; return true to stop and resolve with that text. */
  accept: (text: string) => boolean;
}

export interface QrScanner {
  /** Resolves with the first accepted QR text. Rejects with ScannerError, or an AbortError when stopped. */
  scan(options: ScanOptions): Promise<string>;
}

const SCAN_INTERVAL_MS = 150;

function abortError(): DOMException {
  return new DOMException('Scanning stopped', 'AbortError');
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(abortError());
      },
      { once: true },
    );
  });
}

/** Maps getUserMedia errors to the cases the screen explains in Hebrew. */
function cameraError(error: unknown): ScannerError {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return new ScannerError('permission', error);
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return new ScannerError('no-camera', error);
  if (name === 'NotReadableError' || name === 'AbortError') return new ScannerError('camera-busy', error);
  return new ScannerError('failed', error);
}

interface QrDetector {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>>;
}

let detectorPromise: Promise<QrDetector> | null = null;

/** Loads the QR reader once (code + .wasm from this site). */
function loadDetector(): Promise<QrDetector> {
  detectorPromise ??= (async () => {
    const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
      import('barcode-detector/ponyfill'),
      import('zxing-wasm/reader/zxing_reader.wasm?url'),
    ]);
    prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
    });
    return new BarcodeDetector({ formats: ['qr_code'] });
  })().catch((error: unknown) => {
    detectorPromise = null;
    throw new ScannerError('failed', error);
  });
  return detectorPromise;
}

export const browserScanner: QrScanner = {
  async scan({ video, signal, accept }) {
    if (!window.isSecureContext) throw new ScannerError('insecure');
    if (!navigator.mediaDevices?.getUserMedia) throw new ScannerError('unsupported');

    let stream: MediaStream;
    try {
      // The back camera on phones; any camera on a computer.
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    } catch (error) {
      throw cameraError(error);
    }
    const stop = () => stream.getTracks().forEach((t) => t.stop());
    if (signal.aborted) {
      stop();
      throw abortError();
    }
    try {
      video.muted = true;
      video.playsInline = true; // iPhone: play inside the page, not full screen
      video.srcObject = stream;
      await video.play();
      const detector = await loadDetector();
      while (!signal.aborted) {
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          const codes = await detector.detect(video).catch(() => []);
          const found = codes.find((c) => accept(c.rawValue));
          if (found) return found.rawValue;
        }
        await sleep(SCAN_INTERVAL_MS, signal);
      }
      throw abortError();
    } catch (error) {
      if (error instanceof ScannerError || (error instanceof DOMException && error.name === 'AbortError' && signal.aborted)) throw error;
      throw new ScannerError('failed', error);
    } finally {
      stop();
      video.srcObject = null;
    }
  },
};

export const scanner: QrScanner = browserScanner;
