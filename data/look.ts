/**
 * Pictures to check the answers of data/check.ts by eye: the photo, and next to it the same photo with what the
 * site believes stands there. For one's own screen only: outside Spain the photo is Esri's.
 *
 *   npx vite build --ssr data/look.ts --outDir data/build/js && node data/build/js/look.js <folder> <id> ...
 * ON=2027-02-06 for another eclipse, PHOTO=17 where the close photos are missing.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { Around, HOUSE, TREE } from '../src/around.ts';
import { ECLIPSES, localEclipse } from '../src/eclipse.ts';
import { inSpain, lengthOf, photoTile, squareAt, USE } from '../src/tiles.ts';
import { pretend } from './node.ts';

pretend(process.env.SQUARES ?? 'http://localhost:4186/');
type Row = {
  id: string;
  country: string;
  name: string;
  from: [number, number];
  to: [number, number] | null;
  big: string;
  line: string;
  walk: number | null;
};
const on = process.env.ON ?? '2027-08-02';
const file = `tests/hotels${on === '2027-08-02' ? '' : `-${on}`}.json`;
const rows: Row[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
const eclipse = ECLIPSES.find((e) => e.date === on)!;
const [folder, ...ids] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const Z = 19;
const W = 560;
const safe = (s: string) => s.replace(/[&<>]/g, ' ');

for (const id of ids) {
  // An id of tests/hotels.json, or any spot: 25.69,32.63
  const spot = id.split(',').map(Number) as [number, number];
  const r: Row =
    spot.length > 1
      ? { id, country: '', name: id, from: spot, to: null, big: '', line: '', walk: null }
      : rows.find((v) => v.id === id)!;
  // In the middle: the dot, or with MIDDLE=to the clear spot.
  const [lat, lon] = (process.env.MIDDLE === 'to' && r.to) || r.from;
  const p = squareAt(lat, lon, Z);
  const scale = 256 / lengthOf(lat, Z);
  const [left, top] = [p.x * 256 - W / 2, p.y * 256 - W / 2].map(Math.round);
  // Photos stop earlier in some places: PHOTO=17 asks for coarser ones.
  const P = +(process.env.PHOTO ?? Z);
  const size = W >> (Z - P);
  const o = squareAt(lat, lon, P);
  const [west, north] = [o.x * 256 - size / 2, o.y * 256 - size / 2].map(Math.round);
  const parts: { input: Buffer; left: number; top: number }[] = [];
  const [i0, j0] = [Math.floor(west / 256), Math.floor(north / 256)];
  const n = Math.ceil(W / 256) + 1;
  await Promise.all(
    Array.from({ length: n * n }, async (_, k) => {
      const [i, j] = [i0 + (k % n), j0 + Math.floor(k / n)];
      const got = await fetch(photoTile(P, i, j, inSpain(lat, lon)));
      if (got.ok)
        parts.push({
          input: Buffer.from(await got.arrayBuffer()),
          left: (i - i0) * 256,
          top: (j - j0) * 256,
        });
    }),
  );
  const all = await sharp({ create: { width: n * 256, height: n * 256, channels: 3, background: '#888' } })
    .composite(parts)
    .png()
    .toBuffer();
  const photo = await sharp(all)
    .extract({ left: west - i0 * 256, top: north - j0 * 256, width: size, height: size })
    .resize(W)
    .png()
    .toBuffer();
  let done = () => {};
  const here = new Promise<void>((next) => (done = next));
  let wait = 9;
  const a = new Around(lat, lon, () => --wait || done());
  const me = a.metres(lat, lon);
  a.follow(me.x, me.y, 0);
  await here;
  const paint = Buffer.alloc(W * W * 4);
  const labels: string[] = [];
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const k = a.cell(me.x + (x - W / 2) / scale, me.y + (y - W / 2) / scale);
      if (k < 0) continue;
      const c =
        a.kind[k] === HOUSE
          ? a.sure[k] >= 2
            ? [255, 120, 0, 130]
            : [255, 0, 60, 120]
          : a.kind[k] === TREE
            ? [0, 255, 60, 110]
            : a.use[k] === USE.blind
              ? [190, 0, 255, 130]
              : a.use[k] === USE.water
                ? [0, 120, 255, 110]
                : null;
      if (c) paint.set(c, (y * W + x) * 4);
      if (y % 40 === 20 && x % 40 === 20 && a.kind[k])
        labels.push(
          `<text x="${x}" y="${y}" font-size="11" fill="#fff" stroke="#000" stroke-width=".4">${a.tall[k].toFixed(0)}</text>`,
        );
    }
  const sun = localEclipse(eclipse, lat, lon);
  const at = (to: [number, number]) => {
    const q = squareAt(to[0], to[1], Z);
    return [q.x * 256 - left, q.y * 256 - top];
  };
  // As far as a building of 25 m can hide the Sun.
  const far = (25 / Math.tan((sun.altitude * Math.PI) / 180)) * scale;
  const [ex, ey] = [
    W / 2 + Math.sin((sun.azimuth * Math.PI) / 180) * far,
    W / 2 - Math.cos((sun.azimuth * Math.PI) / 180) * far,
  ];
  const to = r.to && at(r.to);
  const marks = `<line x1="${W / 2}" y1="${W / 2}" x2="${ex}" y2="${ey}" stroke="#ffe000" stroke-width="2"/>
    <circle cx="${W / 2}" cy="${W / 2}" r="5" fill="none" stroke="#fff" stroke-width="2.5"/>
    ${to ? `<circle cx="${to[0]}" cy="${to[1]}" r="6" fill="#00e5ff" stroke="#000"/>` : ''}
    <line x1="10" y1="${W - 12}" x2="${10 + 20 * scale}" y2="${W - 12}" stroke="#fff" stroke-width="4"/>`;
  const svg = (inner: string, w = W, h = W) =>
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" font-family="Helvetica">${inner}</svg>`,
    );
  await sharp({ create: { width: W * 2 + 8, height: W + 40, channels: 3, background: '#111' } })
    .composite([
      { input: photo, left: 0, top: 40 },
      { input: photo, left: W + 8, top: 40 },
      {
        input: await sharp(paint, { raw: { width: W, height: W, channels: 4 } })
          .png()
          .toBuffer(),
        left: W + 8,
        top: 40,
      },
      { input: svg(marks), left: 0, top: 40 },
      { input: svg(marks + labels.join('')), left: W + 8, top: 40 },
      {
        input: svg(
          `<text x="8" y="26" font-size="17" fill="#fff">${safe(`${r.country} ${r.name}: ${r.big} ${r.line} Move ${r.walk} m. Sun ${sun.altitude.toFixed(0)}° high`)}</text>`,
          W * 2 + 8,
          40,
        ),
        left: 0,
        top: 0,
      },
    ])
    .jpeg({ quality: 82 })
    .toFile(`${folder}/${r.country}-${id}.jpg`);
  console.log(`${r.country}-${id}`);
}
