import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import QRCode from 'qrcode';

/**
 * Writes a one-frame Y4M video (raw YUV 4:2:0) showing a QR code. Chromium
 * plays it as the camera (`--use-file-for-fake-video-capture`), so the browser
 * tests scan a real QR code through the real scanning code.
 */
export function writeQrCameraVideo(file: string, text: string, width = 640, height = 480): void {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const quiet = 4;
  const cells = modules.size + quiet * 2;
  const scale = Math.floor((Math.min(width, height) * 0.85) / cells);
  const offsetX = Math.floor((width - cells * scale) / 2);
  const offsetY = Math.floor((height - cells * scale) / 2);

  // Luma: light grey background (like paper), black modules.
  const y = Buffer.alloc(width * height, 220);
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const r = row - quiet;
      const c = col - quiet;
      const dark = r >= 0 && c >= 0 && r < modules.size && c < modules.size && modules.get(r, c);
      const value = dark ? 16 : 255;
      for (let dy = 0; dy < scale; dy++) {
        y.fill(value, (offsetY + row * scale + dy) * width + offsetX + col * scale, (offsetY + row * scale + dy) * width + offsetX + (col + 1) * scale);
      }
    }
  }
  // Chroma: neutral (no color).
  const chroma = Buffer.alloc((width / 2) * (height / 2) * 2, 128);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F15:1 Ip A1:1 C420jpeg\n`), Buffer.from('FRAME\n'), y, chroma]),
  );
}
