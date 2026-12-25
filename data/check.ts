/**
 * How often the site knows the answer: random hotels and beaches along the path of an eclipse, asked the way the site
 * asks for them, from the dot on the map to the words on the card.
 *
 *   PORT=4186 node server/index.ts &
 *   npx vite build --ssr data/check.ts --outDir data/build/js && node data/build/js/check.js 2027-08-02
 * Hotels and beaches come from OpenStreetMap (ODbL). The same ones every time: tests/hotels*.json has the answers.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Around } from '../src/around.ts';
import { ECLIPSES, localEclipse } from '../src/eclipse.ts';
import { loadGround } from '../src/ground.ts';
import { dayAt, Hills, judge, nearest, outside, REACH } from '../src/judge.ts';
import { standNear } from '../src/stands.ts';
import { say } from '../src/words.ts';
import { pretend } from './node.ts';
import { overpass } from './overpass.ts';

pretend(process.env.SQUARES ?? 'http://localhost:4186/');
const [date = '2027-08-02'] = process.argv.slice(2);
const eclipse = ECLIPSES.find((e) => e.date === date)!;
const RAD = Math.PI / 180;
/** South, west, north, east of the path in each country, and how many places to look at there. */
const PATHS: Record<string, Record<string, [string, number]>> = {
  '2027-02-06': {
    AR: ['-46,-73.7,-36,-56', 40],
    UY: ['-35.2,-56,-33.5,-53', 20],
    CL: ['-47,-76,-41,-71', 16],
    BR: ['-34,-54,-32,-52', 4],
    CI: ['4.2,-8,7,-2.4', 12],
    GH: ['4.5,-3.4,8,1.3', 20],
    TG: ['6,0,9,2', 4],
    BJ: ['6,1,9,3', 4],
    NG: ['6,2.6,9.5,6', 8],
  },
  '2027-08-02': {
    ES: ['35.1,-7.6,37.6,-1.5', 34],
    MA: ['33.8,-6.8,36.0,-1.0', 34],
    DZ: ['33.0,-2.3,37.2,8.7', 20],
    TN: ['32.5,7.4,36.6,11.7', 28],
    LY: ['27.0,9.5,33.5,25.2', 10],
    EG: ['21.9,24.6,31.0,36.9', 34],
    SA: ['16.2,36.5,25.0,45.0', 30],
    YE: ['12.0,42.4,18.0,50.0', 10],
  },
};
const WHERE = PATHS[date];
type Place = { id: string; country: string; kind: 'hotel' | 'beach'; name: string; lat: number; lon: number };
type Element = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
};

/** The same dice every time. */
let seed = +date.replaceAll('-', '');
const dice = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
/** August came first. */
const mark = date === '2027-08-02' ? '' : `-${date}`;
const kept = `${process.cwd()}/data/raw/hotels${mark}.json`;
async function draw(): Promise<Place[]> {
  if (existsSync(kept)) return JSON.parse(readFileSync(kept, 'utf8'));
  const out: Place[] = [];
  for (const [country, [box, many]] of Object.entries(WHERE)) {
    const all = await overpass<Element>(
      `area["ISO3166-1"="${country}"][admin_level=2]->.a;(nwr(area.a)(${box})[tourism~"^(hotel|hostel|guest_house|apartment|resort)$"][name];nwr(area.a)(${box})[natural=beach][name];);out center tags;`,
      (e) => e.length > 0,
    );
    const inside = all
      .map((e): Place => ({
        id: `${e.type[0]}${e.id}`,
        country,
        kind: e.tags.natural === 'beach' ? 'beach' : 'hotel',
        name: e.tags['name:en'] ?? e.tags.name,
        ...(e.center ?? { lat: e.lat!, lon: e.lon! }),
      }))
      .filter((p) => localEclipse(eclipse, p.lat, p.lon).dark > 0)
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    const [beaches, hotels] = ['beach', 'hotel'].map((k) => inside.filter((p) => p.kind === k));
    const take = (from: Place[], n: number) =>
      Array.from(
        { length: Math.min(n, from.length) },
        () => from.splice(Math.floor(dice() * from.length), 1)[0],
      );
    console.log(country, hotels.length, 'hotels,', beaches.length, 'beaches in the path');
    const some = take(beaches, Math.round(many * 0.3));
    out.push(...some, ...take(hotels, many - some.length));
  }
  writeFileSync(kept, JSON.stringify(out));
  return out;
}

/** What somebody gets who picks this place from the search. */
async function answer(p: Place) {
  const day = dayAt(eclipse, p.lat, p.lon);
  let done = () => {};
  const all = new Promise<void>((r) => (done = r));
  let left = 9;
  const a = new Around(p.lat, p.lon, () => --left || done());
  const dot = a.metres(p.lat, p.lon);
  a.follow(dot.x, dot.y, day.local.azimuth);
  const [ground] = await Promise.all([loadGround(p.lat, p.lon), all]);
  const at = outside(a, dot.x, dot.y);
  const here = a.place(at.x, at.y);
  const hills = new Hills(ground);
  hills.from(here.lat, here.lon);
  const reach = Math.min(REACH, 60 / Math.tan(Math.max(3, day.local.altitude) * RAD) + 25);
  const known = a.known(at.x, at.y, day.local.azimuth, reach);
  const told = judge(a, hills, day, at.x, at.y);
  const said = say(day.local, eclipse, told, known, 'UTC', 0, null, null);
  const to = said.act === 'move' ? nearest(a, hills, day, at.x, at.y) : null;
  const there = to && a.place(to.x, to.y);
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  const stuck = said.act === 'move' && !to;
  const stand = stuck ? await standNear(eclipse, here.lat, here.lon) : null;
  return {
    ...p,
    from: [round(here.lat), round(here.lon)],
    sun: [Math.round(day.local.altitude), Math.round(day.local.azimuth)],
    big: said.big,
    line: said.line,
    sight: told.sight,
    blind: told.blind,
    on: told.on,
    // Metres to the nearest clear spot, null when there is none.
    walk: said.act === 'move' ? (to ? Math.round(to.r) : null) : 0,
    to: there && [round(there.lat), round(there.lon)],
    // Nowhere to walk to: the good place the site names instead, and how many kilometres away it is.
    ...(stuck && { stand: stand && [stand.name, Math.round(stand.far * 10) / 10] }),
  };
}

const places = await draw();
const out: Awaited<ReturnType<typeof answer>>[] = [];
const todo = [...places];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let p; (p = todo.shift());)
      for (let i = 0; i < 4; i++)
        try {
          out.push(await answer(p));
          if (out.length % 20 === 0) console.log(out.length, 'of', places.length);
          break;
        } catch (e) {
          console.log(p.country, p.name, 'FAILED', String(e));
          await new Promise((r) => setTimeout(r, 5000));
        }
  }),
);
out.sort((a, b) => places.findIndex((p) => p.id === a.id) - places.findIndex((p) => p.id === b.id));
writeFileSync(`tests/hotels${mark}.json`, JSON.stringify(out, null, 1));

const kinds = [...new Set(out.map((o) => o.big))].sort();
const tell = (name: string, some: typeof out) => {
  const n = (big: string) => some.filter((o) => o.big === big).length;
  const stuck = some.filter((o) => o.walk === null);
  const walks = some
    .filter((o) => o.walk)
    .map((o) => o.walk!)
    .sort((a, b) => a - b);
  console.log(
    `${name}: ${some.length} |`,
    kinds
      .filter(n)
      .map((k) => `${k} ${n(k)}`)
      .join(' | '),
    `| walk: median ${walks[walks.length >> 1] ?? '-'} m, most ${walks.at(-1) ?? '-'} m, nowhere ${stuck.length}, of which ${stuck.filter((o) => o.stand).length} get a good place to go to`,
  );
};
tell('all', out);
for (const kind of ['hotel', 'beach'])
  tell(
    kind,
    out.filter((o) => o.kind === kind),
  );
for (const c of Object.keys(WHERE))
  tell(
    c,
    out.filter((o) => o.country === c),
  );
