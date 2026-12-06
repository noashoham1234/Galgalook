import { RECEIPT_FILE_LIMITS, RECEIPT_SCAN_MESSAGES } from '@galgalook/shared';

/** A Hebrew message the screen shows as it is. */
export class ReceiptFileError extends Error {}

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new ReceiptFileError(RECEIPT_SCAN_MESSAGES.badFile));
    reader.readAsDataURL(blob);
  });

/** Bytes of a base64 data URL. */
export const dataUrlBytes = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);

/**
 * "צילום קבלה" (5c): a chosen file → a data URL ready to send. A PDF goes as it is (≤ 4 MB). A photo
 * (any type the browser can open – also an iPhone's HEIC in Safari) is turned the right way up,
 * shrunk to a 2000 px long side and saved as JPEG, lowering the quality until it is ≤ 3 MB.
 */
export async function prepareReceiptFile(file: File): Promise<string> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > RECEIPT_FILE_LIMITS.pdfBytes) throw new ReceiptFileError(RECEIPT_SCAN_MESSAGES.pdfTooBig);
    const url = await readAsDataUrl(file);
    // Some systems give a PDF no type: fix the header.
    return url.replace(/^data:[^;]*;base64,/, 'data:application/pdf;base64,');
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ReceiptFileError(RECEIPT_SCAN_MESSAGES.badFile);
  }
  const scale = Math.min(1, RECEIPT_FILE_LIMITS.imageLongSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new ReceiptFileError(RECEIPT_SCAN_MESSAGES.badFile);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.75, 0.65, 0.55, 0.45]) {
    const url = canvas.toDataURL('image/jpeg', quality);
    if (dataUrlBytes(url) <= RECEIPT_FILE_LIMITS.imageBytes) return url;
  }
  throw new ReceiptFileError(RECEIPT_SCAN_MESSAGES.imageTooBig);
}
