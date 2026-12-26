/**
 * Asks the site for what people will want first, so that it is ready when they come: the checked places to stand, the
 * towns, then the hotels, best known first. Beside the running site, with its image:
 *   sudo docker run --rm --network host --cpus 0.5 --memory 512m -v ./data:/app/data:ro -v ./copy:/copy:ro \
 *     eclipse-spot node data/warm.ts http://127.0.0.1:4180 2027-08-02
 * Visitors go first: the site hands out turns to whoever had the fewest. Run it again after a stop, what is there is quick.
 */
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { ECLIPSES, pathMargin } from '../src/eclipse.ts';
import { Atlas } from '../src/places.ts';
import { squareAt } from '../src/tiles.ts';

const [site, date, most = '1e9'] = process.argv.slice(2);
const eclipse = ECLIPSES.find((e) => e.date === date)!;
const read = (f: string) => JSON.parse(readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'));
const wanted = new Set<string>();
const hills = (lat: number, lon: number, zoom: number, metres: number) => {
  const [up, side] = [metres / 111132, metres / (111320 * Math.cos((lat * Math.PI) / 180))];
  // Pieces are half a tile wide.
  const [a, b] = [squareAt(lat + up, lon - side, zoom + 1), squareAt(lat - up, lon + side, zoom + 1)];
  for (let x = Math.floor(a.x); x <= b.x; x++)
    for (let y = Math.floor(a.y); y <= b.y; y++) wanted.add(`hills/${zoom}/${x}/${y}.webp`);
};
/** Everything one spot asks for: see loadGround and slopes in src/ground.ts, follow in src/around.ts. */
const add = (lat: number, lon: number) => {
  if (pathMargin(eclipse, lat, lon) < 0) return;
  const { x, y } = squareAt(lat, lon);
  const zoom = (metres: number) =>
    Math.ceil(Math.log2((156543 * Math.cos((lat * Math.PI) / 180)) / metres / 1.1));
  hills(lat, lon, zoom(2000), 128000);
  hills(lat, lon, zoom(120), 19200);
  hills(lat, lon, 12, 500);
  for (const i of [-1, 0, 1])
    for (const j of [-1, 0, 1]) wanted.add(`around/${Math.floor(x) + i}/${Math.floor(y) + j}.webp`);
};
const stands: [number, string, number, number][] = Object.values(read(`stands/${date}.json`)).flat() as never;
for (const [, , lat, lon] of stands) add(lat, lon);
console.log(`${stands.length} places to stand: ${wanted.size} files`);
const { places } = new Atlas(read('places.json'));
for (const p of [...places].sort((a, b) => b.people - a.people)) add(p.lat, p.lon);
console.log(`and the towns: ${wanted.size}`);
const names = new DatabaseSync(`${process.env.COPY_DIR ?? '/copy'}/${date}/search.db`, { readOnly: true });
const sleep = 'hotel|hôtel|hostal|hostel|resort|riad |pension|pensión|parador|camping|auberge|فندق'.split(
  '|',
);
const hotels = names
  .prepare(
    `select lat, lon from place where ${sleep.map(() => 'name like ?').join(' or ')} order by weight desc`,
  )
  .all(...sleep.map((w) => `%${w}%`)) as { lat: number; lon: number }[];
for (const h of hotels) add(h.lat, h.lon);
console.log(`and ${hotels.length} hotels: ${wanted.size}`);

const list = [...wanted].slice(0, Number(most));
const start = Date.now();
let [n, bytes, lost] = [0, 0, 0];
await Promise.all(
  Array.from({ length: 5 }, async () => {
    for (let path; (path = list[n++]);) {
      // A visitor gets ninety squares in one go. This one is many visitors, one after the other.
      const headers = { 'cf-connecting-ip': `warm-${Math.floor(n / 80)}` };
      for (let k = 0; ; k++) {
        const r = await fetch(`${site}/${path}`, { headers }).catch(() => null);
        const size = r ? (await r.arrayBuffer().catch(() => new ArrayBuffer())).byteLength : 0;
        if (r?.ok || r?.status === 404) {
          bytes += size;
          break;
        }
        if (k > 5) {
          lost++;
          break;
        }
        await new Promise((next) => setTimeout(next, 8000));
      }
      if (n % 1000 === 0)
        console.log(
          `${new Date().toISOString().slice(11, 19)} ${n} of ${list.length}, ${Math.round(bytes / 1e6)} MB, ${lost} lost, ${Math.round(((Date.now() - start) / n) * (list.length - n) * 0.0000166667)} min to go`,
        );
    }
  }),
);
console.log(`ready: ${list.length - lost} files, ${lost} lost`);
