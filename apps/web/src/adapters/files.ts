/**
 * File output adapter (PDF labels, later CSV exports).
 *
 * Browser and native shells handle downloads and printing differently, so
 * screens call this interface only. Both actions must be called directly in a
 * click handler with a file that is ALREADY made (browsers block new tabs
 * and downloads that start later, e.g. on iPhone).
 */
export interface FileOutput {
  /** Offer a generated file to the user (download in a browser, share sheet in a native app). */
  saveFile(name: string, data: Blob): void;
  /**
   * Open a PDF in the device's viewer, from which the user prints (at 100%).
   * Returns false when the browser blocked it (then offer the download).
   */
  openPdf(data: Blob): boolean;
}

/** Object URLs are freed after a while (the opened tab has loaded by then). */
function withUrl(data: Blob, action: (url: string) => void) {
  const url = URL.createObjectURL(data);
  action(url);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const browserFileOutput: FileOutput = {
  saveFile(name, data) {
    withUrl(data, (url) => {
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.rel = 'noopener';
      document.body.append(a);
      a.click();
      a.remove();
    });
  },
  openPdf(data) {
    let opened = false;
    withUrl(data, (url) => {
      opened = window.open(url, '_blank') !== null;
    });
    return opened;
  },
};

export const fileOutput: FileOutput = browserFileOutput;
