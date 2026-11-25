import QRCode from 'qrcode';

/**
 * QR code geometry, independent of how it is drawn (SVG on screen, vector
 * PDF for labels). Error correction "M" (15%) keeps the code readable with
 * small scratches while staying coarse enough for a small label.
 */
export interface QrMatrix {
  /** Modules per side (without the quiet zone). */
  size: number;
  /** true = dark module, row by row. */
  isDark(row: number, col: number): boolean;
}

export function qrMatrix(text: string): QrMatrix {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  return { size: modules.size, isDark: (row, col) => Boolean(modules.get(row, col)) };
}

/**
 * One SVG path for all dark modules (unit squares, quiet zone included in the
 * offset). Neighbouring modules in a row are merged into one rectangle.
 */
export function qrSvgPath(matrix: QrMatrix, quietZone = 4): string {
  const parts: string[] = [];
  for (let row = 0; row < matrix.size; row++) {
    let col = 0;
    while (col < matrix.size) {
      if (!matrix.isDark(row, col)) {
        col++;
        continue;
      }
      const start = col;
      while (col < matrix.size && matrix.isDark(row, col)) col++;
      parts.push(`M${start + quietZone} ${row + quietZone}h${col - start}v1h${start - col}z`);
    }
  }
  return parts.join('');
}
