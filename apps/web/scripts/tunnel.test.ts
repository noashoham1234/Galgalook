import { describe, expect, it } from 'vitest';
import { findTunnelUrl, tunnelBanner } from './tunnel.ts';

describe('dev:tunnel', () => {
  it('finds the quick-tunnel address in cloudflared output', () => {
    const output = `2026-11-26T15:00:00Z INF +--------------------------------------------------------------------------------------------+
2026-11-26T15:00:00Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2026-11-26T15:00:00Z INF |  https://brave-otter-galaxy-12.trycloudflare.com                                           |`;
    expect(findTunnelUrl(output)).toBe('https://brave-otter-galaxy-12.trycloudflare.com');
    expect(findTunnelUrl('INF Starting tunnel')).toBeNull();
    expect(findTunnelUrl('Requesting new quick Tunnel on https://api.trycloudflare.com/tunnel')).toBeNull();
  });

  it('the banner tells how to open it and warns that the site is public while it runs', () => {
    const text = tunnelBanner('https://x.trycloudflare.com', '[QR]');
    expect(text).toContain('https://x.trycloudflare.com');
    expect(text).toContain('[QR]');
    expect(text).toContain('נתוני הדגמה');
    expect(text).toContain('Ctrl+C');
  });
});
