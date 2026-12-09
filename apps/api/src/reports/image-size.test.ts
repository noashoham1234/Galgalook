import { describe, expect, it } from 'vitest';
import { APP_LOGO_PNG_BASE64 } from './app-logo.ts';
import { fitTo, imageSize } from './image-size.ts';

// A 3 × 2 JPEG (smallest baseline file: SOI, DQT, SOF0, DHT…, SOS, EOI – only the header matters here).
const jpeg = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x02, 0x00, 0x03, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9,
]);

describe('imageSize', () => {
  it('reads a PNG and a JPEG; anything else → null', () => {
    expect(imageSize(Buffer.from(APP_LOGO_PNG_BASE64, 'base64'))).toEqual({ width: 192, height: 192 });
    expect(imageSize(jpeg)).toEqual({ width: 3, height: 2 });
    expect(imageSize(Uint8Array.from([1, 2, 3]))).toBeNull();
  });

  it('fits a picture to a height and a maximum width', () => {
    expect(fitTo({ width: 400, height: 100 }, 50, 300)).toEqual({ width: 200, height: 50 });
    expect(fitTo({ width: 1000, height: 100 }, 50, 300)).toEqual({ width: 300, height: 30 });
  });
});
