import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pretend } from '../data/node';
import { hill } from '../server/sources';
import { loadGround, slopes } from '../src/ground';
import { hillHeight, PIECE, placeOf, squareAt, stepOf, ZOOM } from '../src/tiles';

/** A terrain tile as Amazon has it: 256 by 256 points, metres in three bytes. */
const tile = (height: (i: number, j: number) => number) => {
  const data = Buffer.alloc(256 * 256 * 3);
  for (let k = 0; k < 65536; k++) {
    const v = Math.round((height(k & 255, k >> 8) + 32768) * 256);
    [data[k * 3], data[k * 3 + 1], data[k * 3 + 2]] = [v >> 16, (v >> 8) & 255, v & 255];
  }
  return sharp(data, { raw: { width: 256, height: 256, channels: 3 } })
    .png()
    .toBuffer();
};
afterEach(() => vi.unstubAllGlobals());

describe('hills', () => {
  it('lose no more than half a step on the way, from the sea bed to the highest mountain', async () => {
    const height = (i: number, j: number) => -400 + ((i * 7919 + j * 104729) % 9250) + (i % 9) / 9;
    const whole = await tile(height);
    for (const zoom of [6, 10, 12])
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        const { data, info } = await sharp(await hill(whole, zoom, a, b))
          .raw()
          .toBuffer({ resolveWithObject: true });
        expect([info.width, info.height]).toEqual([PIECE, PIECE]);
        let worst = 0;
        for (let k = 0; k < PIECE * PIECE; k++) {
          const real = Math.max(0, height(a * PIECE + (k % PIECE), b * PIECE + Math.floor(k / PIECE)));
          const got = hillHeight(data[k * info.channels], data[k * info.channels + 1], zoom);
          worst = Math.max(worst, Math.abs(got - real));
        }
        expect(worst).toBeLessThanOrEqual(stepOf(zoom) / 2 + 0.01);
      }
  });

  /** One long gentle land, the same whichever tiles it is read from. */
  const land = (lat: number, lon: number) =>
    900 + 500 * Math.sin(lat * 7) + 300 * Math.cos(((((lon % 360) + 360) % 360) * Math.PI) / 18);
  const serve = () => {
    pretend('http://x/');
    const asked = new Set<string>();
    vi.stubGlobal('fetch', async (url: URL) => {
      const [z, x, y] = /hills\/(\d+)\/(\d+)\/(\d+)\.webp$/.exec(String(url))!.slice(1).map(Number);
      asked.add(`${z}/${x}/${y}`);
      const whole = await tile((i, j) => {
        const p = placeOf((x >> 1) + (i + 0.5) / 256, (y >> 1) + (j + 0.5) / 256, z);
        return land(p.lat, p.lon);
      });
      return new Response(new Uint8Array(await hill(whole, z, x & 1, y & 1)));
    });
    return asked;
  };
  it.each([
    ['Málaga', 36.7213, -4.4214],
    ['Luxor', 25.6872, 32.6396],
    ['the far north', 66.5, 25.7],
    ['where the day changes', -17.8, 179.96],
  ])('lie where they are: %s', async (_, lat, lon) => {
    const asked = serve();
    const g = await loadGround(lat, lon);
    for (const [x, y, off] of [
      [0, 0, 8],
      [5000, -12000, 8],
      [-17000, 16000, 8],
      [60000, 30000, 80],
      [-90000, -100000, 80],
    ]) {
      const la = lat + y / 111132;
      const lo = lon + x / (111320 * Math.cos((lat * Math.PI) / 180));
      expect(Math.abs(g.height(x, y) - land(la, lo))).toBeLessThan(off);
    }
    // 1.6 MB in 14 files, once.
    expect(asked.size).toBeLessThan(50);
  });
  it('and so does the ground close by', async () => {
    serve();
    const { x, y } = squareAt(36.7213, -4.4214);
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const n = 5;
    const up = await slopes(i, j, ZOOM, n);
    up.forEach((z, k) => {
      const p = placeOf(i + (k % n) / (n - 1), j + Math.floor(k / n) / (n - 1));
      expect(Math.abs(z - land(p.lat, p.lon))).toBeLessThan(1);
    });
  });
});
