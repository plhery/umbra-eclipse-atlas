// The site and the squares of the world it asks for. Squares are made once, then kept on disk.
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip as gzipped } from 'node:zlib';
import { LANGS } from '../src/lang/list.ts';
import { WORLD, ZOOM } from '../src/tiles.ts';
import { copies, matters } from './copy.ts';
import { hands } from './hands.ts';
import { allowance, Busy, line, trim, visitor } from './limits.ts';
import { hill, remember, terrain } from './sources.ts';

const [brotli, gzip] = [promisify(brotliCompress), promisify(gzipped)];

const PORT = Number(process.env.PORT ?? 4180);
const CACHE = process.env.CACHE_DIR ?? join(import.meta.dirname, '../.cache');
const SITE = process.env.SITE_DIR ?? join(import.meta.dirname, '../dist');
/** Squares lined up with a photo are not the same ones. */
const VERSION = `v10${WORLD ? '-photo' : ''}`;
/** Where the site lives, for the picture under a shared link and the other languages: only a whole address will do there. */
const HOME = process.env.SITE_URL?.replace(/\/$/, '');
/** A try-out that search engines should leave alone. */
const HIDDEN = process.env.NOINDEX === '1';

type Made = { made: Buffer; whole: boolean };
const making = new Map<string, Promise<Made>>();
const make = hands(Number(process.env.HANDS ?? 2));
/** Making a square is half waiting for others to answer, so there are more at a time than hands to do the counting. */
const turn = line(Number(process.env.AT_ONCE ?? 10), 180);
/** Ten spots in one go, then a new one every twenty seconds. */
const maySquare = allowance(90, 0.5);
const maySearch = allowance(30, 0.5);
const mayHills = allowance(400, 8);
const MOST = Number(process.env.CACHE_GB ?? 20) * 1e9;
/** Pieces of hill asked of Amazon at a time. Each is held here until it is on disk. */
const lift = line(40, 5000);
const tidyUp = () => trim(CACHE, MOST).catch(console.error);
tidyUp();
setInterval(tidyUp, 600e3).unref();

/** Made once, for everybody who asks at the same time, then read from disk. */
function stored(name: string, make: () => Promise<Made>) {
  let one = making.get(name);
  if (!one) {
    one = (async () => {
      const file = join(CACHE, name);
      try {
        return { made: await readFile(file), whole: true };
      } catch {
        const { made, whole } = await make();
        if (!whole) return { made, whole };
        await mkdir(join(file, '..'), { recursive: true });
        await writeFile(`${file}.part`, made);
        await rename(`${file}.part`, file);
        return { made, whole };
      }
    })();
    making.set(name, one);
    one.finally(() => making.delete(name)).catch(() => {});
  }
  return one;
}
const square = (x: number, y: number, who: string) =>
  stored(join(VERSION, `${x}`, `${y}.webp`), async () => {
    if (!maySquare(who)) throw new Busy();
    return turn(who, () => make(x, y));
  });
/** The hills pass through here too: Amazon never learns who looks where, and is asked once. */
const tile = (z: number, x: number, y: number, who: string) =>
  stored(join('hills', `${z}`, `${x}`, `${y}.png`), async () => {
    if (!mayHills(who)) throw new Busy();
    return { made: await lift(who, () => terrain(z, x, y)), whole: true };
  });
const hills = (z: number, x: number, y: number, who: string) =>
  stored(join('hills', `${z}`, `${x}`, `${y}.webp`), async () => {
    const { made } = await tile(z, x >> 1, y >> 1, who);
    return { made: await hill(made, z, x & 1, y & 1), whole: true };
  });

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};
/** The site itself, squeezed once and kept: it is small. */
const site = remember(80, async (path) => {
  const full = join(SITE, normalize(path.replace(/\/$/, '/index.html')));
  const found = full.startsWith(SITE) && (await stat(full).catch(() => null));
  if (!found || !found.isFile()) return null;
  const type = TYPES[extname(full)] ?? 'application/octet-stream';
  let plain = await readFile(full);
  if (HOME && full.endsWith('.html')) {
    const whole = (_: string, before: string, to: string) => `${before}${new URL(to, HOME + path)}"`;
    plain = Buffer.from(
      plain
        .toString()
        .replace(/(<(?:meta [^>]*content|link rel="(?:canonical|alternate)"[^>]* href)=")(\.[^"]*)"/g, whole),
    );
  }
  const packs = /text|json|svg/.test(type) && plain.length > 1000;
  const squeezed = (how: 'br' | 'gzip') =>
    how === 'br'
      ? brotli(plain, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })
      : gzip(plain, { level: 9 });
  return {
    type,
    plain,
    br: packs ? await squeezed('br') : null,
    gzip: packs ? await squeezed('gzip') : null,
  };
});
/** Squeezing the big ones takes seconds: done before anybody asks. */
readdir(join(SITE, 'assets')).then(
  async (all) => {
    for (const name of all) await site(`/assets/${name}`);
  },
  () => {},
);
async function file(path: string, accept: string, res: ServerResponse) {
  const found = await site(path);
  if (!found) return void res.writeHead(404).end();
  const how = (['br', 'gzip'] as const).find((h) => found[h] && accept.includes(h));
  const body = how ? found[how]! : found.plain;
  res.writeHead(200, {
    'content-type': found.type,
    'content-length': body.length,
    // Without no-transform Cloudflare slips its own visitor counter into the page.
    'cache-control': path.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'no-cache, no-transform',
    vary: 'accept-encoding',
    ...(how && { 'content-encoding': how }),
  });
  res.end(body);
}

createServer(async (req, res) => {
  let path = '';
  res.setHeader('x-content-type-options', 'nosniff');
  if (HIDDEN) res.setHeader('x-robots-tag', 'noindex, nofollow');
  try {
    const { pathname, searchParams: query } = new URL(`http://x${req.url}`);
    path = decodeURIComponent(pathname);
    const [, x, y] = /^\/around\/(\d+)\/(\d+)\.webp$/.exec(path) ?? [];
    if (HIDDEN && path === '/robots.txt') return void res.end('User-agent: *\nDisallow: /\n');
    if (path === '/find') {
      const words = query.get('q') ?? '';
      if (words.trim().length < 3) return void res.writeHead(400).end();
      if (!maySearch(visitor(req))) throw new Busy();
      const lang = LANGS.find((l) => l.code === query.get('lang'))?.code;
      const near = { lat: Number(query.get('lat')) || 0, lon: Number(query.get('lon')) || 0 };
      const copy = copies.find((c) => c.eclipse.date === query.get('on'));
      if (!copy) return void res.writeHead(404).end();
      res.writeHead(200, { 'content-type': TYPES['.json'], 'cache-control': 'private, max-age=86400' });
      return void res.end(JSON.stringify(copy.names.find(words.slice(0, 120), near, lang)));
    }
    const folder = LANGS.find((l) => l.path && path === `/${l.path.slice(0, -1)}`);
    if (folder) return void res.writeHead(301, { location: folder.path }).end();
    // Whole tiles (.png) are for pages opened before 26 December 2026: they can go in February.
    const whole = path.endsWith('.png');
    const [, hz, hx, hy] = (/^\/hills\/(\d+)\/(\d+)\/(\d+)\.(?:webp|png)$/.exec(path) ?? []).map(Number);
    const wide = whole ? 2 ** hz : 2 ** (hz + 1);
    const far = hx < wide && hy < wide && hz <= 15;
    if (!x && !far) return await file(path, String(req.headers['accept-encoding'] ?? ''), res);
    if (!far && (+x >= 2 ** ZOOM || +y >= 2 ** ZOOM || !matters(+x, +y)))
      return void res.writeHead(404).end();
    const { made, whole: done } = far
      ? await (whole ? tile : hills)(hz, hx, hy, visitor(req))
      : await square(+x, +y, visitor(req));
    res.writeHead(200, {
      'content-type': TYPES[extname(path)],
      'content-length': made.length,
      // Somebody did not answer: good enough for now, and asked again next time.
      'cache-control': done ? 'public, max-age=2592000' : 'no-store',
    });
    res.end(made);
  } catch (e) {
    // An address that is not one.
    if (e instanceof URIError || (e as { code?: string }).code === 'ERR_INVALID_URL')
      return void res.writeHead(400).end();
    const busy = e instanceof Busy;
    // Never what somebody typed.
    if (!busy) console.error(path, e);
    if (!res.headersSent)
      res.writeHead(busy ? 503 : 502, { 'cache-control': 'no-store', 'retry-after': '10' });
    res.end();
  }
}).listen(PORT, () => {
  for (const c of copies) console.log(`own map of ${c.eclipse.date}, release ${c.release}`);
  console.log(`http://localhost:${PORT}`);
});
