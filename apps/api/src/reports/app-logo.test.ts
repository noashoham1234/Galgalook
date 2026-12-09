import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { APP_LOGO_PNG_BASE64 } from './app-logo.ts';

describe('report logo', () => {
  it('is the same picture as the app icon (apps/web/public/icons/pwa-192x192.png)', () => {
    const icon = readFileSync(fileURLToPath(new URL('../../../web/public/icons/pwa-192x192.png', import.meta.url)));
    expect(APP_LOGO_PNG_BASE64).toBe(icon.toString('base64'));
  });
});
