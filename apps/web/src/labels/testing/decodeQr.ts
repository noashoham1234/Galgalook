import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { qrMatrix } from '../../lib/qrMatrix.ts';

/**
 * Test helper: draws a QR item of a label page as a black-and-white bitmap
 * (as a printer would) and decodes it with zxing – the reader the phone uses.
 */
const require = createRequire(import.meta.url);
let prepared = false;

/** 24-bit BMP (bottom-up rows) from a grey-level function. */
function bmp(width: number, height: number, isDark: (x: number, y: number) => boolean): Uint8Array {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const buf = Buffer.alloc(54 + rowSize * height, 0);
  buf.write('BM', 0, 'ascii');
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(rowSize * height, 34);
  for (let y = 0; y < height; y++) {
    const row = 54 + (height - 1 - y) * rowSize;
    for (let x = 0; x < width; x++) buf.fill(isDark(x, y) ? 0 : 255, row + x * 3, row + x * 3 + 3);
  }
  return new Uint8Array(buf);
}

/** Decodes the QR code a label item encodes, at `pxPerMm` (≈ 300 dpi = 12). */
export async function decodeQrItem(item: { size: number; value: string }, pxPerMm = 6): Promise<string[]> {
  if (!prepared) {
    const wasm = readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm'));
    prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) } });
    prepared = true;
  }
  const matrix = qrMatrix(item.value);
  const px = Math.round(item.size * pxPerMm);
  const cell = px / (matrix.size + 8);
  const image = bmp(px, px, (x, y) => {
    const row = Math.floor(y / cell) - 4;
    const col = Math.floor(x / cell) - 4;
    return row >= 0 && col >= 0 && row < matrix.size && col < matrix.size && matrix.isDark(row, col);
  });
  const results = await readBarcodes(new Blob([image as BlobPart]), { formats: ['QRCode'], tryHarder: true });
  return results.filter((r) => r.isValid).map((r) => r.text);
}
