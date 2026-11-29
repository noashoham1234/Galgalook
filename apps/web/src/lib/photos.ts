import { REPAIR_PHOTO_LIMITS } from '@galgalook/shared';

/** Shown when the browser cannot read the picture (e.g. HEIC on a computer browser). */
export const PHOTO_UNREADABLE = 'לא ניתן לקרוא את התמונה. נסו לצלם שוב או לבחור תמונה מסוג JPG או PNG.';
export const PHOTO_TOO_BIG = 'התמונה גדולה מדי גם אחרי הקטנה. נסו תמונה אחרת.';

/** Approximate bytes of a base64 data URL's content. */
function dataUrlSize(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Math.floor((base64.length * 3) / 4);
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  // createImageBitmap applies the phone's rotation (EXIF), so portrait photos stay upright.
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      /* fall back to an <img> below */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(PHOTO_UNREADABLE);
  }
}

/**
 * Shrinks a photo ON THE DEVICE before it is sent (decided 2026-11-26): at most
 * 1600 px on the long side, saved as JPEG, and the quality lowered step by step
 * until it is under 1 MB. Any format the browser can open works (an iPhone's
 * HEIC opens in Safari); the server receives only JPEG.
 */
export async function shrinkPhoto(file: File): Promise<string> {
  const image = await decode(file);
  try {
    const scale = Math.min(1, REPAIR_PHOTO_LIMITS.maxLongSide / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(PHOTO_UNREADABLE);
    // White behind transparent PNG parts (JPEG has no transparency).
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image.source, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.7, 0.58, 0.45]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrlSize(dataUrl) <= REPAIR_PHOTO_LIMITS.maxBytes) return dataUrl;
    }
    throw new Error(PHOTO_TOO_BIG);
  } finally {
    image.close();
  }
}
