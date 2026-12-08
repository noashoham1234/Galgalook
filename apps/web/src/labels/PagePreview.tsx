import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { qrMatrix, qrSvgPath } from '../lib/qrMatrix.ts';
import { MM_PER_PT, type LabelPage, type PageItem } from './types.ts';

const FONT_FAMILY: Record<string, string> = {
  sans: "'Heebo Variable', Heebo, Arial, sans-serif",
  'sans-bold': "'Heebo Variable', Heebo, Arial, sans-serif",
  'serif-bold': "'Times New Roman', Times, serif",
};

function QrItem({ item }: { item: Extract<PageItem, { kind: 'qr' }> }) {
  const { size, path } = useMemo(() => {
    const m = qrMatrix(item.value);
    return { size: m.size + 8, path: qrSvgPath(m, 4) };
  }, [item.value]);
  return (
    <svg x={item.x} y={item.y} width={item.size} height={item.size} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/**
 * Text that shrinks (down to minSizePt) when it is wider than maxWidth – long
 * names still fit the label. Measured in the browser, again once the web
 * font has loaded.
 */
function TextItem({ item }: { item: Extract<PageItem, { kind: 'text' }> }) {
  const ref = useRef<SVGTextElement>(null);
  const [sizePt, setSizePt] = useState(item.sizePt);
  useLayoutEffect(() => setSizePt(item.sizePt), [item.sizePt, item.text]);
  useEffect(() => {
    const el = ref.current;
    if (!el || !item.maxWidth || typeof el.getComputedTextLength !== 'function') return;
    const fit = () => {
      el.setAttribute('font-size', String(item.sizePt * MM_PER_PT));
      const width = el.getComputedTextLength();
      if (width > item.maxWidth!) setSizePt(Math.max(item.minSizePt ?? item.sizePt, (item.sizePt * item.maxWidth!) / width));
      else setSizePt(item.sizePt);
    };
    fit();
    void document.fonts?.ready.then(fit);
  }, [item.text, item.sizePt, item.maxWidth, item.minSizePt]);
  // direction rtl: "start" is the right edge.
  return (
    <text
      ref={ref}
      x={item.x}
      y={item.y}
      direction="rtl"
      textAnchor={item.align === 'center' ? 'middle' : item.align === 'right' ? 'start' : 'end'}
      fontSize={sizePt * MM_PER_PT}
      fontFamily={FONT_FAMILY[item.font]}
      fontWeight={item.font === 'sans' ? 400 : 700}
      fill={item.color}
    >
      {item.text}
    </text>
  );
}

function Item({ item }: { item: PageItem }) {
  switch (item.kind) {
    case 'rect':
      return (
        <rect x={item.x} y={item.y} width={item.w} height={item.h} fill={item.fill ?? 'none'} stroke={item.stroke} strokeWidth={item.lineWidthMm ?? 0.3} />
      );
    case 'line':
      return (
        <line
          x1={item.x1}
          y1={item.y1}
          x2={item.x2}
          y2={item.y2}
          stroke={item.color}
          strokeWidth={item.lineWidthMm}
          strokeDasharray={item.dashMm?.join(' ')}
        />
      );
    case 'circle':
      return <circle cx={item.cx} cy={item.cy} r={item.r} fill="none" stroke={item.color} strokeWidth={item.lineWidthMm} />;
    case 'qr':
      return <QrItem item={item} />;
    case 'text':
      return <TextItem item={item} />;
    case 'image':
      return (
        <image
          href={item.href}
          x={item.x}
          y={item.y}
          width={item.w}
          height={item.h}
          opacity={item.opacity ?? 1}
          preserveAspectRatio={item.fit === 'cover' ? 'xMidYMid slice' : item.align === 'left' ? 'xMinYMax meet' : 'xMidYMid meet'}
        />
      );
  }
}

/**
 * One label page as SVG – the on-screen preview, or (print) the printed page. Decorative
 * for screen readers: the page lists the labels as text next to it.
 */
export function PagePreview({ page, print = false }: { page: LabelPage; print?: boolean }) {
  return (
    <svg
      viewBox={`0 0 ${page.widthMm} ${page.heightMm}`}
      // Printed: the exact paper size in millimetres (print at 100%).
      className={print ? 'print-page block bg-white' : 'h-auto w-full bg-white shadow-md ring-1 ring-navy-200'}
      // 1px less than the paper (2026-12-08): a page exactly as tall as the sheet could round up and push an empty sheet.
      style={print ? { width: `calc(${page.widthMm}mm - 1px)`, height: `calc(${page.heightMm}mm - 1px)` } : undefined}
      aria-hidden="true"
      data-testid={print ? 'print-page' : 'label-page-preview'}
    >
      {page.items.map((item, i) => (
        <Item key={i} item={item} />
      ))}
    </svg>
  );
}
