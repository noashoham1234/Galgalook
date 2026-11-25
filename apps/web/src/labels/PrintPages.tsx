import { createPortal } from 'react-dom';
import { PagePreview } from './PagePreview.tsx';
import type { LabelPage } from './types.ts';

/**
 * The pages the browser prints ("הדפסה" → window.print()). Hidden on screen;
 * when printing, everything else on the page is hidden (see index.css) and the
 * paper size / zero margins come from @page, so the labels print at their
 * exact size in millimetres.
 */
export function PrintPages({ pages }: { pages: LabelPage[] }) {
  const first = pages[0];
  if (!first) return null;
  return createPortal(
    <div className="print-root" aria-hidden="true">
      <style>{`@page { size: ${first.widthMm}mm ${first.heightMm}mm; margin: 0; }`}</style>
      {pages.map((page, i) => (
        <PagePreview key={i} page={page} print />
      ))}
    </div>,
    document.body,
  );
}
