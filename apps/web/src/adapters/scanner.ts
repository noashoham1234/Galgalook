/**
 * QR scanning adapter.
 *
 * Screens must use this interface instead of calling camera APIs directly,
 * so a native (Capacitor) scanner can replace the browser one in the future.
 * Phase 3 will add a browser implementation (camera access requires HTTPS).
 */
export interface QrScanner {
  /** true if scanning can work on this device/browser. */
  isSupported(): Promise<boolean>;
  /** Starts scanning and resolves with the decoded text of the first QR code. */
  scanOnce(signal?: AbortSignal): Promise<string>;
}

export const notAvailableScanner: QrScanner = {
  isSupported: async () => false,
  scanOnce: async () => {
    throw new Error('QR scanning is not available before Phase 3');
  },
};

export const scanner: QrScanner = notAvailableScanner;
