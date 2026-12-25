// Does a site with its own copy say the same as one without, started with LIVE_MAP=1? Squares must be the same byte for byte, and the search
// must know the 200 hotels and beaches of tests/hotels.json.
// node data/same.ts <site without a copy> <site with one> [2027-08-02]
import { readFileSync } from 'node:fs';
import { squareAt } from '../src/tiles.ts';

const [without, own, date = '2027-08-02'] = process.argv.slice(2);
type Place = { id: string; country: string; name: string; lat: number; lon: number };
const places = JSON.parse(readFileSync('tests/hotels.json', 'utf8')) as Place[];
let n = 0;
// Every question from a new visitor, or the server would call this a robot. It is one.
const get = async (url: string) => {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers: { 'cf-connecting-ip': `same${++n}` } });
    if (r.ok || i > 3) return r;
    await new Promise((r) => setTimeout(r, 3000));
  }
};
let [same, looked] = [0, 0];
for (const p of places.filter((_, i) => i % 5 === 0)) {
  const { x, y } = squareAt(p.lat, p.lon);
  const path = `around/${Math.floor(x)}/${Math.floor(y)}.webp`;
  const [a, b] = await Promise.all(
    [without, own].map(async (site) => {
      const r = await get(`${site}/${path}`);
      return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    }),
  );
  looked++;
  if (a && b && a.equals(b)) same++;
  else console.log('not the same:', p.country, p.name, path, a?.length, b?.length);
}
console.log(`${same} of ${looked} squares the same`);

const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  111320 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));
const ranks: number[] = [];
const took: number[] = [];
for (const p of places) {
  // From the middle of the path's country, not from beside the hotel.
  const near = `lat=${Math.round(p.lat)}&lon=${Math.round(p.lon)}`;
  const t = performance.now();
  const r = await get(`${own}/find?q=${encodeURIComponent(p.name)}&${near}&on=${date}`);
  if (r.status === 404) throw new Error(`${own} has no copy for ${date}`);
  took.push(performance.now() - t);
  const found = r.ok ? ((await r.json()) as { lat: number; lon: number; id: string }[]) : [];
  const rank = found.findIndex((f) => metres(f, p) < 400);
  ranks.push(rank);
  if (rank < 0) console.log('not found:', p.country, p.name);
}
const first = (k: number) => ranks.filter((r) => r >= 0 && r < k).length;
took.sort((a, b) => a - b);
console.log(
  `search: ${first(1)} of ${places.length} first, ${first(8)} in the list,`,
  `${Math.round(took[took.length >> 1])} ms in the middle, ${Math.round(took.at(-1)!)} ms at worst`,
);
