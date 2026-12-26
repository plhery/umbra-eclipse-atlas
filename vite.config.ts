import preact from '@preact/preset-vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { about, ABOUT } from './src/about/page.ts';
import { ar } from './src/lang/ar.ts';
import { de } from './src/lang/de.ts';
import { en, type Lang } from './src/lang/en.ts';
import { es } from './src/lang/es.ts';
import { fr } from './src/lang/fr.ts';
import { it } from './src/lang/it.ts';
import { CHOICE, LANGS, type Code } from './src/lang/list.ts';
import { pt } from './src/lang/pt.ts';

/** What the site is called, and where its code is. Here and nowhere else. */
const NAME = 'Cover the Sun';
const CODE = 'https://github.com/plhery/umbra-eclipse-atlas';

const WORDS: Record<Code, Lang> = { en, es, pt, fr, de, it, ar };
const LOCALES: Record<Code, string> = {
  en: 'en_GB',
  es: 'es_ES',
  pt: 'pt_BR',
  fr: 'fr_FR',
  de: 'de_DE',
  it: 'it_IT',
  ar: 'ar_AR',
};
type One = (typeof LANGS)[number];
type Page = 'index.html' | 'about.html';

/** The front door speaks English. Whoever chose another language, or whose browser speaks one of ours, goes on to that. */
const paths = Object.fromEntries(LANGS.flatMap((l) => (l.path ? [[l.code, l.path]] : [])));
const choose = `<script>
      (() => {
        const to = ${JSON.stringify(paths)};
        let said = new URLSearchParams(location.search).get('lang');
        try {
          said ||= localStorage.getItem('${CHOICE}');
        } catch {}
        for (const one of said ? [said] : navigator.languages) {
          const code = one.slice(0, 2);
          if (code === 'en') return;
          if (to[code]) return location.replace(to[code] + location.search + location.hash);
        }
      })();
    </script>`;

/** One page in one language. Those in a folder of their own reach the rest one floor up. */
function translate(html: string, page: Page, { code, path, tag }: One) {
  const w = WORDS[code];
  const root = path && '../';
  const file = page === 'index.html' ? '' : page;
  const other = (lang: string, to: string) =>
    `<link rel="alternate" hreflang="${lang}" href="${(root || './') + to + file}" />`;
  const said: Record<string, string> = {
    LANG: tag,
    DIR: code === 'ar' ? 'rtl' : 'ltr',
    ROOT: root,
    TITLE: file ? `${ABOUT[code].title}, %NAME%` : w.title,
    DESCRIPTION: w.description,
    LOCALE: LOCALES[code],
    ASK: w.ask,
    PICK: w.pick,
    PICTURE: w.picture,
    SHARE: path ? `share-${code}.jpg` : 'share.jpg',
    CHOOSE: path ? '' : choose,
    ALTERNATES: [...LANGS.map((l) => other(l.tag, l.path)), other('x-default', '')].join('\n    '),
    BODY: file && about(code, CODE),
  };
  return (path ? html.replace(/(src|href|content)="\.\/(?!")/g, '$1="../') : html)
    .replace(/(?:<!--)?%([A-Z]+)%(?:-->)?/g, (all, key) => said[key] ?? all)
    .replaceAll('%NAME%', NAME);
}

const pages: Plugin = {
  name: 'pages',
  enforce: 'post',
  // data/check.ts and data/stands.ts are built too, and have no pages.
  apply: (_, { isSsrBuild }) => !isSsrBuild,
  configureServer({ middlewares }) {
    middlewares.use((req, _, next) => {
      const one = LANGS.find((l) => l.path && req.url!.startsWith(`/${l.path}`));
      if (one) req.url = req.url!.slice(one.path.length);
      next();
    });
  },
  transformIndexHtml(html, { originalUrl, path, server }) {
    if (!server) return;
    const one = LANGS.find((l) => l.path && originalUrl?.startsWith(`/${l.path}`)) ?? LANGS[0];
    return translate(html, path.endsWith('about.html') ? 'about.html' : 'index.html', one);
  },
  generateBundle(_, bundle) {
    for (const page of ['index.html', 'about.html'] as const) {
      const made = bundle[page];
      if (made?.type !== 'asset') throw new Error(`No ${page}`);
      const html = String(made.source);
      for (const one of LANGS) {
        const words = Object.values(bundle).find(
          (c) => c.type === 'chunk' && c.facadeModuleId?.endsWith(`/src/lang/${one.code}.ts`),
        );
        const early =
          page === 'index.html' && one.path
            ? `<link rel="modulepreload" crossorigin href="./${words!.fileName}">\n  </head>`
            : '</head>';
        const source = translate(html.replace('</head>', early), page, one);
        if (one.path) this.emitFile({ type: 'asset', fileName: one.path + page, source });
        else made.source = source;
      }
    }
    /** For whoever puts it on the home screen of a phone. */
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
  plugins: [preact(), pages],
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
