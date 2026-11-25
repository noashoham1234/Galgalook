import hebrewBoldUrl from '../assets/fonts/heebo-hebrew-700.ttf?url';
import hebrewRegularUrl from '../assets/fonts/heebo-hebrew-400.ttf?url';
import type { LabelFonts } from './pdf.ts';

let fontsPromise: Promise<LabelFonts> | null = null;

/** Loads the embedded label fonts from this site (once). */
export function loadLabelFonts(): Promise<LabelFonts> {
  fontsPromise ??= Promise.all(
    [hebrewRegularUrl, hebrewBoldUrl].map(async (url) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Font ${url}: ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    }),
  )
    .then(([hebrewRegular, hebrewBold]) => ({ hebrewRegular: hebrewRegular!, hebrewBold: hebrewBold! }))
    .catch((error: unknown) => {
      fontsPromise = null;
      throw error;
    });
  return fontsPromise;
}
