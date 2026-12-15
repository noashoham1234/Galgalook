import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WHEELIT_LOGO_SVG_BASE64 } from './wheelit-logo.ts';

describe('report header logo', () => {
  it('is the brand file as it is (apps/web/public/brand/wheelit-logo.svg)', () => {
    const file = readFileSync(fileURLToPath(new URL('../../../web/public/brand/wheelit-logo.svg', import.meta.url)));
    expect(WHEELIT_LOGO_SVG_BASE64).toBe(file.toString('base64'));
  });
});
