import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { APP_LOGO_PNG_BASE64 } from './app-logo.ts';

describe('report logo', () => {
  it('is the brand file as it is (apps/web/public/brand/wheelit-logo.png)', () => {
    const icon = readFileSync(fileURLToPath(new URL('../../../web/public/brand/wheelit-logo.png', import.meta.url)));
    expect(APP_LOGO_PNG_BASE64).toBe(icon.toString('base64'));
  });
});
