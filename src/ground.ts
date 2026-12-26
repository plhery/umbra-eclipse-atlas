import { turn } from './geo';
import { root } from './lang';
import { hillHeight, PIECE, squareAt } from './tiles';

const RAD = Math.PI / 180;
/** The Earth, a little flatter than it is, because air bends light down along it. */
const EARTH = 6371000 / 0.87;
const UP = 111132;
const across = (lat: number) => 111320 * Math.cos(lat * RAD);

/** Heights above the sea, from the open terrain tiles by way of our own server. Points are 256 to a tile. */
const kept = new Map<string, Promise<Float32Array>>();
function heights(zoom: number, x: number, y: number) {
  const n = (2 ** zoom * 256) / PIECE;
  const key = `${zoom}/${((x % n) + n) % n}/${y}`;
  let tile = kept.get(key);
  if (!tile) {
    tile = read(root(`hills/${key}.webp`), zoom);
    tile.catch(() => kept.delete(key));
    kept.set(key, tile);
    if (kept.size > 320) kept.delete(kept.keys().next().value!);
  }
  return tile;
}
async function read(url: URL, zoom: number) {
  const { data } = await pixels(await fetch(url));
  return Float32Array.from({ length: PIECE * PIECE }, (_, k) =>
    hillHeight(data[k * 4], data[k * 4 + 1], zoom),
  );
}
/** Which piece a point is in, and where. */
const pieceOf = (i: number, j: number) => ({
  key: `${Math.floor(i / PIECE)}/${Math.floor(j / PIECE)}`,
  at: (j & (PIECE - 1)) * PIECE + (i & (PIECE - 1)),
});

/** The plain numbers of a picture that is not one. */
export async function pixels(source: Response) {
  if (!source.ok) throw new Error(`${source.url}: ${source.status}`);
  const file = await source.blob();
  const open = () => createImageBitmap(file, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  // A busy device sometimes gives up on a good picture: ask twice.
  const image = await open().catch(() => new Promise((r) => setTimeout(r, 300)).then(open));
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(image, 0, 0);
  image.close();
  return c.getImageData(0, 0, canvas.width, canvas.height);
}

/** Squares of the near map, metres each; then of the wide one around it. */
const FINE = 320;
const STEP = 120;
const FAR = 128;
const WIDE = 2000;
const HALF = (FINE * STEP) / 2;

/** The land around one place, as far as anyone can see from there. */
export class Ground {
  constructor(
    readonly lat: number,
    readonly lon: number,
    readonly near: Float32Array,
    readonly wide: Float32Array,
  ) {}

  /** Metres east and north of the middle. */
  local(lat: number, lon: number) {
    return { x: turn(lon - this.lon) * across(this.lat), y: (lat - this.lat) * UP };
  }
  height(x: number, y: number) {
    if (Math.abs(x) < HALF - STEP && Math.abs(y) < HALF - STEP) return between(this.near, FINE, STEP, x, y);
    // The wide map narrows towards the poles, like the planet does.
    const w = (x * across(this.lat + y / UP)) / across(this.lat);
    return between(this.wide, FAR, WIDE, w, y);
  }

  /**
   * The highest the land stands in one direction, in degrees above the horizon, seen from 2 m up,
   * and how far away that is, in metres.
   */
  skyline(x: number, y: number, azimuth: number, reach = 125000) {
    const eye = Math.max(0, this.height(x, y)) + 2;
    const sin = Math.sin(azimuth * RAD);
    const cos = Math.cos(azimuth * RAD);
    let best = -90;
    let far = 0;
    for (let d = 180; d < reach; d += Math.max(100, d * 0.012)) {
      const a = (this.height(x + sin * d, y + cos * d) - eye) / d - d / (2 * EARTH);
      if (a > best) [best, far] = [a, d];
    }
    return { angle: Math.atan(best) / RAD, far };
  }
}

function between(a: Float32Array, n: number, step: number, x: number, y: number) {
  const u = Math.max(0, Math.min(n - 1.001, x / step + n / 2 - 0.5));
  const v = Math.max(0, Math.min(n - 1.001, n / 2 - 0.5 - y / step));
  const i = u | 0;
  const j = v | 0;
  const f = u - i;
  const g = v - j;
  const k = j * n + i;
  return (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + n] * (1 - f) + a[k + n + 1] * f) * g;
}

export async function loadGround(lat: number, lon: number) {
  const square = async (n: number, metres: number, steady: boolean) => {
    const zoom = Math.ceil(Math.log2((156543 * Math.cos(lat * RAD)) / metres / 1.1));
    const wanted = Array.from({ length: n * n }, (_, k) => {
      const x = ((k % n) - n / 2 + 0.5) * metres;
      const la = Math.max(-85, Math.min(85, lat + ((n / 2 - 0.5 - Math.floor(k / n)) * metres) / UP));
      const p = squareAt(la, turn(lon + x / across(steady ? lat : la)), zoom);
      return pieceOf(Math.floor(p.x * 256), Math.floor(p.y * 256));
    });
    const got = new Map<string, Float32Array>();
    await Promise.all(
      [...new Set(wanted.map((w) => w.key))].map(async (key) => {
        const [x, y] = key.split('/').map(Number);
        got.set(key, await heights(zoom, x, y));
      }),
    );
    return Float32Array.from(wanted, (w) => got.get(w.key)![w.at]);
  };
  const [near, wide] = await Promise.all([square(FINE, STEP, true), square(FAR, WIDE, false)]);
  return new Ground(lat, lon, near, wide);
}

/** The lie of the land close by: 30 m squares, smoothed, for one map square and a little around it. */
export async function slopes(x: number, y: number, zoom: number, n: number) {
  const Z = 12;
  const k = 2 ** (Z - zoom) * 256;
  const [x0, y0] = [x * k, y * k];
  const step = k / (n - 1);
  const get = new Map<string, Float32Array>();
  const span = [-3, k + 3];
  await Promise.all(
    span.flatMap((a) =>
      span.map(async (b) => {
        const { key } = pieceOf(Math.floor(x0 + a), Math.floor(y0 + b));
        if (!get.has(key)) {
          get.set(key, new Float32Array(PIECE * PIECE));
          const [i, j] = key.split('/').map(Number);
          get.set(key, await heights(Z, i, j));
        }
      }),
    ),
  );
  const at = (i: number, j: number) => {
    const p = pieceOf(i, j);
    return get.get(p.key)?.[p.at] ?? 0;
  };
  const smooth = (u: number, v: number) => {
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [f, g] = [u - i, v - j];
    return (
      (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g
    );
  };
  return Float32Array.from({ length: n * n }, (_, m) => {
    const u = x0 + (m % n) * step - 0.5;
    const v = y0 + Math.floor(m / n) * step - 0.5;
    let sum = smooth(u, v) * 2;
    for (const [a, b] of [
      [1.3, 0],
      [-1.3, 0],
      [0, 1.3],
      [0, -1.3],
    ])
      sum += smooth(u + a, v + b);
    return sum / 6;
  });
}
