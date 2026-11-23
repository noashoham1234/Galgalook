/**
 * File output adapter (PDF labels, CSV exports, printing).
 *
 * Browser and native shells handle downloads and printing differently,
 * so screens call this interface only. Implemented in Phase 3 (PDF labels)
 * and Phase 6 (CSV/Excel export).
 */
export interface FileOutput {
  /** Offer a generated file to the user (download in a browser, share sheet in a native app). */
  saveFile(name: string, data: Blob): Promise<void>;
  /** Open a print preview for a generated PDF. */
  printPdf(data: Blob): Promise<void>;
}

export const notAvailableFileOutput: FileOutput = {
  saveFile: async () => {
    throw new Error('File export is not available in Phase 1');
  },
  printPdf: async () => {
    throw new Error('PDF printing is not available before Phase 3');
  },
};

export const fileOutput: FileOutput = notAvailableFileOutput;
