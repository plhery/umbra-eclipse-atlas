// Where the world comes from: trees, buildings, roads and water, all read from open data, a small piece at a time.
import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { fromUrl, type GeoTIFFImage } from 'geotiff';
import { PbfReader } from 'pbf';
import { PMTiles } from 'pmtiles';
import sharp from 'sharp';
import { packHill, photoTile, PIECE } from '../src/tiles.ts';
import { copyOf, LIVE, type Theme } from './copy.ts';
import { shelf } from './limits.ts';

const RAD = Math.PI / 180;

/**
 * Everything big a thread keeps to have it at hand for the squares next door: trees, heights, pieces of map, photos.
 * One spot needs some 60 MB of it.
 */
export const keep = shelf(Number(process.env.KEEP_MB ?? 96) * 1e6);
/** Keeps the last few small answers, and asks only once for what several people want at the same time. */
export function remember<T>(size: number, make: (key: string) => Promise<T>) {
  const kept = new Map<string, Promise<T>>();
  const get = (key: string) => {
    let one = kept.get(key);
    if (one) kept.delete(key);
    else {
      one = make(key);
      one.catch(() => kept.delete(key));
    }
    kept.set(key, one);
    if (kept.size > size) kept.delete(kept.keys().next().value!);
    return one;
  };
  return Object.assign(get, { forget: (key: string) => void kept.delete(key) });
}
/** A big file that once failed to open or read may go on failing: drop it and open it afresh. */
async function afresh<T>(file: { forget(key: string): void }, key: string, read: () => Promise<T>) {
  try {
    return await read();
  } catch {
    file.forget(key);
    return read();
  }
}

export async function ask(url: string, init?: RequestInit) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(25000) });
      if (r.ok || r.status === 404 || r.status === 403) return r;
      if (i > 2) throw new Error(`${r.status} from ${new URL(url).host}`);
    } catch (e) {
      if (i > 2) throw e;
    }
    await new Promise((r) => setTimeout(r, 400 * 3 ** i));
  }
}

// ---------------------------------------------------------------- trees: Meta and WRI, every square metre of land
const TREES = 'https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/';
const treeSheet = remember(40, async (key) => {
  // Open sea has no sheet.
  if (!(await ask(`${TREES}${key}.tif`, { headers: { Range: 'bytes=0-15' } })).ok) return null;
  return (await fromUrl(`${TREES}${key}.tif`)).getImage();
});
const quadkey = (z: number, x: number, y: number) =>
  Array.from({ length: z }, (_, n) => ((x >> (z - 1 - n)) & 1) + 2 * ((y >> (z - 1 - n)) & 1)).join('');
/** Tree heights in metres, 512 squares a side: the same squares as map tiles at zoom 16. */
export const trees = keep(
  'trees',
  async (key) => {
    const [x, y] = key.split('/').map(Number);
    const name = quadkey(10, x >> 6, y >> 6);
    return afresh(treeSheet, name, async () => {
      const sheet = await treeSheet(name);
      if (!sheet) return new Uint8Array(512 * 512);
      const [i, j] = [(x & 63) * 512, (y & 63) * 512];
      const [band] = (await sheet.readRasters({ window: [i, j, i + 512, j + 512] })) as Uint8Array[];
      const out = new Uint8Array(band);
      for (let k = 0; k < out.length; k++) if (out[k] === 255) out[k] = 0;
      return out;
    });
  },
  (t) => t.byteLength,
);

// ---------------------------------------------------------------- buildings, roads, water: our own copy, cut out of Overture's tiles
const BUCKET = 'https://overturemaps-extras-us-west-2.s3.amazonaws.com/';
/** Releases come monthly and old ones go away, so look which one is there. */
const release = (() => {
  let at = 0;
  let last: Promise<string> | null = null;
  return () => {
    if (!last || Date.now() - at > 86400e3) {
      at = Date.now();
      last = ask(`${BUCKET}?list-type=2&prefix=tiles/&delimiter=/`)
        .then((r) => r.text())
        .then((t) =>
          [...t.matchAll(/<Prefix>tiles\/([\d.-]+)\/<\/Prefix>/g)]
            .map((m) => m[1])
            .sort()
            .at(-1)!,
        );
      last.catch(() => (last = null));
    }
    return last;
  };
})();
const archive = remember(8, async (key) => new PMTiles(`${BUCKET}tiles/${key}.pmtiles`));
/** From a tenth of a megabyte in a desert to ten of them in Málaga. */
const overture = (theme: Theme) => {
  const tile = keep(
    theme,
    async (key) => {
      const [z, x, y] = key.split('/').map(Number);
      const ours = copyOf(z, x, y);
      if (!ours && !LIVE) throw new Error('no map of our own here');
      const name = ours ? '' : `${await release()}/${theme}`;
      const got = ours
        ? await ours.tiles[theme].getZxy(z, x, y)
        : await afresh(archive, name, async () => (await archive(name)).getZxy(z, x, y));
      if (!got) return null;
      return { tile: new VectorTile(new PbfReader(new Uint8Array(got.data))), bytes: got.data.byteLength };
    },
    // Its names and numbers, once read, take about as much again.
    (t) => (t?.bytes ?? 0) * 2,
  );
  return async (key: string) => (await tile(key))?.tile ?? null;
};
export const buildings = overture('buildings');
export const roads = overture('transportation');
export const base = overture('base');
export const features = (tile: VectorTile | null, layer: string): VectorTileFeature[] => {
  const l = tile?.layers[layer];
  return l ? Array.from({ length: l.length }, (_, i) => l.feature(i)) : [];
};

// ---------------------------------------------------------------- heights: Google, where it looked (Africa, Asia, the Americas)
/** Name of the square of the globe a place is in, the way Google files them (S2, level 7). */
export function cellName(lat: number, lon: number) {
  const c = Math.cos(lat * RAD);
  const p = [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const [x, y, z] = p;
  const a = p.map(Math.abs);
  let face = a[0] > a[1] ? (a[0] > a[2] ? 0 : 2) : a[1] > a[2] ? 1 : 2;
  if (p[face] < 0) face += 3;
  const [u, v] = [
    [y / x, z / x],
    [-x / y, z / y],
    [-x / z, -y / z],
    [z / x, y / x],
    [z / y, -x / y],
    [-y / z, -x / z],
  ][face];
  const flat = (w: number) => (w >= 0 ? 0.5 * Math.sqrt(1 + 3 * w) : 1 - 0.5 * Math.sqrt(1 - 3 * w));
  const i = Math.floor(flat(u) * 128);
  const j = Math.floor(flat(v) * 128);
  const order = [
    [0, 1, 3, 2],
    [0, 3, 1, 2],
    [2, 3, 1, 0],
    [2, 1, 3, 0],
  ];
  const next = [1, 0, 0, 3];
  let turn = face & 1;
  let id = face;
  for (let k = 6; k >= 0; k--) {
    const at = order[turn][(((i >> k) & 1) << 1) | ((j >> k) & 1)];
    id = id * 4 + at;
    turn ^= next[at];
  }
  return ((id * 2 + 1) * 4).toString(16).padStart(5, '0');
}
/** Metres on the grid Google draws on (UTM). */
export function utm(lat: number, lon: number, zone: number, south: boolean) {
  const [a, e2, k0] = [6378137, 0.00669437999014, 0.9996];
  const ep = e2 / (1 - e2);
  const s = Math.sin(lat * RAD);
  const c = Math.cos(lat * RAD);
  const t = Math.tan(lat * RAD) ** 2;
  const n = a / Math.sqrt(1 - e2 * s * s);
  const q = ep * c * c;
  const A = c * (lon - (zone * 6 - 183)) * RAD;
  const m =
    a *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * lat * RAD -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * lat * RAD) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * lat * RAD) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * lat * RAD));
  return {
    x:
      k0 * n * (A + ((1 - t + q) * A ** 3) / 6 + ((5 - 18 * t + t * t + 72 * q - 58 * ep) * A ** 5) / 120) +
      500000,
    y:
      k0 *
        (m +
          n *
            Math.tan(lat * RAD) *
            ((A * A) / 2 +
              ((5 - t + 9 * q + 4 * q * q) * A ** 4) / 24 +
              ((61 - 58 * t + t * t + 600 * q - 330 * ep) * A ** 6) / 720)) +
      (south ? 1e7 : 0),
  };
}
const GOOGLE = 'https://storage.googleapis.com/open-buildings-temporal-data/';
type Sheet = { image: GeoTIFFImage; box: number[]; zone: number; south: boolean };
const sheets = remember(12, async (cell): Promise<Sheet[]> => {
  const list = await ask(
    `https://storage.googleapis.com/storage/v1/b/open-buildings-temporal-data/o?prefix=v1/geotiffs/${cell}_2023_06_30/tile&fields=items(name)&maxResults=1000`,
  );
  const { items = [] } = (await list.json()) as { items?: { name: string }[] };
  return Promise.all(
    items.map(async ({ name }) => {
      const image = await (await fromUrl(GOOGLE + name)).getImage();
      const code = image.getGeoKeys()?.ProjectedCSTypeGeoKey ?? 0;
      return { image, box: image.getBoundingBox(), zone: code % 100, south: code >= 32700 };
    }),
  );
});
const block = keep(
  'heights',
  async (key) => {
    const [cell, n, i, j] = key.split('/');
    const { image } = (await sheets(cell))[+n];
    const [x, y] = [+i * 512, +j * 512];
    const [height, there] = (await image.readRasters({
      window: [x, y, Math.min(x + 512, image.getWidth()), Math.min(y + 512, image.getHeight())],
      samples: [1, 2],
    })) as Float32Array[];
    return { height, there, wide: Math.min(512, image.getWidth() - x) };
  },
  (b) => b.height.byteLength + b.there.byteLength,
);
/**
 * What Google saw from space over a square given by three of its corners: heights, and how sure it is that
 * a building is there. Null where it did not look.
 */
export async function seen(side: number, corner: Spot, right: Spot, down: Spot) {
  const mid = { lat: (right.lat + down.lat) / 2, lon: (right.lon + down.lon) / 2 };
  const cell = cellName(mid.lat, mid.lon);
  for (const [n, { image, box, zone, south }] of (await sheets(cell)).entries()) {
    const at = (q: Spot) => utm(q.lat, q.lon, zone, south);
    const p = at(mid);
    if (p.x < box[0] || p.x > box[2] || p.y < box[1] || p.y > box[3]) continue;
    const [step] = image.getResolution();
    const [o, r, d] = [corner, right, down]
      .map(at)
      .map((m) => [(m.x - box[0]) / step, (box[3] - m.y) / step]);
    const spot = (i: number, j: number) => {
      const [u, v] = [(i + 0.5) / side, (j + 0.5) / side];
      return [0, 1].map((k) => Math.floor(o[k] + (r[k] - o[k]) * u + (d[k] - o[k]) * v));
    };
    const [w, h] = [image.getWidth(), image.getHeight()];
    const blocks = new Map<string, Awaited<ReturnType<typeof block>>>();
    const want = new Set<string>();
    for (let j = 0; j < side; j += 32)
      for (let i = 0; i < side; i += 32)
        for (const [a, b] of [spot(i, j), spot(i + 31, j + 31)])
          if (a >= 0 && b >= 0 && a < w && b < h) want.add(`${cell}/${n}/${a >> 9}/${b >> 9}`);
    await Promise.all([...want].map(async (k) => blocks.set(k, await block(k))));
    const height = new Float32Array(side * side);
    const there = new Float32Array(side * side);
    let from: Awaited<ReturnType<typeof block>> | undefined;
    let [ca, cb] = [NaN, NaN];
    for (let j = 0, k = 0; j < side; j++)
      for (let i = 0; i < side; i++, k++) {
        const [u, v] = [(i + 0.5) / side, (j + 0.5) / side];
        const a = Math.floor(o[0] + (r[0] - o[0]) * u + (d[0] - o[0]) * v);
        const b = Math.floor(o[1] + (r[1] - o[1]) * u + (d[1] - o[1]) * v);
        if (a >> 9 !== ca || b >> 9 !== cb) {
          [ca, cb] = [a >> 9, b >> 9];
          from = blocks.get(`${cell}/${n}/${ca}/${cb}`);
        }
        if (!from) continue;
        const m = (b & 511) * from.wide + (a & 511);
        height[k] = Math.max(0, from.height[m]);
        there[k] = Math.max(0, from.there[m]);
      }
    return { height, there };
  }
  return null;
}
type Spot = { lat: number; lon: number };

// ---------------------------------------------------------------- hills: Terrain Tiles, put together by Mapzen
export async function terrain(z: number, x: number, y: number) {
  const r = await ask(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`);
  if (!r.ok) throw new Error(`${r.status} for the hills`);
  return Buffer.from(await r.arrayBuffer());
}
/** A quarter of one of those, a fifth of the weight for the same land: their last byte says 4 mm, and is noise. */
export async function hill(tile: Buffer, zoom: number, i: number, j: number) {
  const { data } = await sharp(tile)
    .removeAlpha()
    .extract({ left: i * PIECE, top: j * PIECE, width: PIECE, height: PIECE })
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let k = 0; k < data.length; k += 3) {
    const v = packHill(data[k] * 256 + data[k + 1] + data[k + 2] / 256 - 32768, zoom);
    [data[k], data[k + 1], data[k + 2]] = [v >> 8, v & 255, 0];
  }
  return sharp(data, { raw: { width: PIECE, height: PIECE, channels: 3 } })
    .webp({ lossless: true, effort: 5 })
    .toBuffer();
}

// ---------------------------------------------------------------- the photo, only to line the trees up with it
/** How green each metre is, over a square of 4 by 4 map tiles at zoom 17. */
export async function greenery(x: number, y: number, spain: boolean) {
  const out = new Float32Array(1024 * 1024);
  await Promise.all(
    Array.from({ length: 16 }, async (_, n) => {
      const [i, j] = [n & 3, n >> 2];
      const r = await ask(photoTile(17, x + i, y + j, spain));
      if (!r.ok) throw new Error(`${r.status} for a photo`);
      const { data, info } = await sharp(await r.arrayBuffer())
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      if (info.width !== 256 || info.height !== 256 || info.channels < 3) return;
      for (let k = 0; k < 65536; k++) {
        const [r8, g8, b8] = [
          data[k * info.channels],
          data[k * info.channels + 1],
          data[k * info.channels + 2],
        ];
        const light = (r8 + g8 + b8) / 3;
        if (light < 25 || light > 120) continue;
        const green = Math.max(0, Math.min(0.5, (2 * g8 - r8 - b8) / (light + 20)));
        out[(j * 256 + (k >> 8)) * 1024 + i * 256 + (k & 255)] = green;
      }
    }),
  );
  return out;
}
