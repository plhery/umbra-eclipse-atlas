import preact from '@preact/preset-vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** What the site is called, and where its code is. Here and nowhere else. */
const NAME = 'Cover the Sun';
const CODE = 'https://github.com/plhery/umbra-eclipse-atlas';

const named: Plugin = {
  name: 'named',
  transformIndexHtml: (html) => html.replaceAll('%NAME%', NAME).replaceAll('%CODE%', CODE),
  /** For whoever puts it on the home screen of a phone. */
  generateBundle() {
    const icon = (src: string, sizes: string, type: string, purpose: string) => ({
      src,
      sizes,
      type,
      purpose,
    });
    const source = JSON.stringify({
      name: NAME,
      short_name: NAME,
      start_url: './',
      display: 'standalone',
      background_color: '#a9d8e2',
      theme_color: '#a9d8e2',
      icons: [
        icon('./icon.svg', 'any', 'image/svg+xml', 'any'),
        icon('./icon-512.png', '512x512', 'image/png', 'any maskable'),
      ],
    });
    this.emitFile({ type: 'asset', fileName: 'app.webmanifest', source });
  },
};

// Relative base: the built site works from any folder, not only a domain root.
export default defineConfig({
  base: './',
  plugins: [preact(), named],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: ['index.html', 'about.html'] },
  },
  server: {
    proxy: Object.fromEntries(['/around', '/hills', '/find'].map((p) => [p, 'http://localhost:4180'])),
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 },
});
