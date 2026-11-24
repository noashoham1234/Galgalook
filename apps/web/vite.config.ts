/// <reference types="vitest/config" />
import { networkInterfaces } from 'node:os';
import { defineConfig, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { listAddresses, phoneBanner, pickLanAddress } from './scripts/lanAddress.ts';

const APP_NAME = 'גלגלוק';
const NAVY = '#1b3354';
const WEB_PORT = 5173;
/** The API listens on 127.0.0.1 only; the browser reaches it through this dev server. */
const API_TARGET = `http://127.0.0.1:${process.env.API_PORT ?? 3000}`;
/** Shown by the web app when the API cannot be reached (e.g. while it restarts). */
const API_UNAVAILABLE = 'אין חיבור לשרת כרגע. נסו שוב בעוד כמה שניות.';

/**
 * Forwards /api to the API. If the API is down or restarting, answer with a
 * clear 503 + Hebrew message instead of a bare proxy error.
 */
const apiProxy: Record<string, ProxyOptions> = {
  '/api': {
    target: API_TARGET,
    xfwd: true,
    configure(proxy) {
      proxy.on('error', (_error, _req, res) => {
        if (!('writeHead' in res) || res.headersSent || res.writableEnded) return;
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ statusCode: 503, message: API_UNAVAILABLE }));
      });
    },
  },
};

/** With `--host` (npm run dev:phone), print the one address the phone should open. */
function phoneUrlBanner(): Plugin {
  return {
    name: 'galgalook-phone-url',
    apply: 'serve',
    configureServer(server) {
      if (!server.config.server.host) return;
      server.httpServer?.once('listening', () => {
        // Printed just after Vite's own address list, so it is the last thing on screen.
        setTimeout(() => {
          const address = pickLanAddress(listAddresses(networkInterfaces()));
          server.config.logger.info(`\n${phoneBanner(address, WEB_PORT)}\n`);
        }, 300);
      });
    },
  };
}

export default defineConfig({
  plugins: [
    phoneUrlBanner(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon-180x180.png'],
      manifest: {
        name: `${APP_NAME} – ניהול כיסאות גלגלים`,
        short_name: APP_NAME,
        description: 'מערכת לניהול מלאי ושיוך כיסאות גלגלים',
        lang: 'he',
        dir: 'rtl',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: NAVY,
        background_color: '#f8fafc',
        icons: [
          { src: 'icons/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // App-shell caching only. Never cache API / patient data.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    port: WEB_PORT,
    strictPort: true,
    // The web app calls the API on the same address (/api/v1/...), and this dev
    // server forwards those calls to the API. So a phone needs only one address,
    // and login cookies (Phase 2c) stay on the same site.
    proxy: apiProxy,
  },
  // `npm run preview` (and the browser tests) use the same forwarding.
  preview: {
    proxy: apiProxy,
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    css: false,
  },
});
