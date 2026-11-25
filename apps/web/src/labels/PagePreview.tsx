import { useMemo } from 'react';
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
      // direction rtl: "start" is the right edge.
      return (
        <text
          x={item.x}
          y={item.y}
          direction="rtl"
          textAnchor={item.align === 'center' ? 'middle' : item.align === 'right' ? 'start' : 'end'}
          fontSize={item.sizePt * MM_PER_PT}
          fontFamily={FONT_FAMILY[item.font]}
          fontWeight={item.font === 'sans' ? 400 : 700}
          fill={item.color}
        >
          {item.text}
        </text>
      );
  }
}

/**
 * On-screen preview of one printed page (same data as the PDF). Decorative
 * for screen readers: the page lists the labels as text next to it.
 */
export function PagePreview({ page, print = false }: { page: LabelPage; print?: boolean }) {
  return (
    <svg
      viewBox={`0 0 ${page.widthMm} ${page.heightMm}`}
      // Printed: the exact paper size in millimetres (print at 100%).
      className={print ? 'print-page block bg-white' : 'h-auto w-full bg-white shadow-md ring-1 ring-navy-200'}
      style={print ? { width: `${page.widthMm}mm`, height: `${page.heightMm}mm` } : undefined}
      aria-hidden="true"
      data-testid={print ? 'print-page' : 'label-page-preview'}
    >
      {page.items.map((item, i) => (
        <Item key={i} item={item} />
      ))}
    </svg>
  );
}
