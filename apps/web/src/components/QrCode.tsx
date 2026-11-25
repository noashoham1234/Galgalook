import { useMemo } from 'react';
import { qrMatrix, qrSvgPath } from '../lib/qrMatrix.ts';

const QUIET_ZONE = 4;

/** A crisp, scannable QR code (vector SVG). `label` is read by screen readers. */
export function QrCode({ value, label, className = 'size-44' }: { value: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const matrix = qrMatrix(value);
    return { size: matrix.size + QUIET_ZONE * 2, path: qrSvgPath(matrix, QUIET_ZONE) };
  }, [value]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={`bg-white ${className}`}
      data-qr-value={value}
    >
      <path d={path} fill="#000" />
    </svg>
  );
}
