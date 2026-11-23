import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Generates the PNG icons in public/icons from the single source SVG.
// To replace the logo later: overwrite public/icons/favicon.svg and run `npm run icons`.
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#1b3354' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#1b3354' } },
  },
  images: ['public/icons/favicon.svg'],
});
