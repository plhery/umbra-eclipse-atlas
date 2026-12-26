/**
 * Places to stand around every suggested town and every big one, each checked down to the trees by the site's own judge.
 *
 * Needs a server of its own for the squares, then runs as one bundle (LIVE_MAP: for paths without a copy yet):
 *   PORT=4186 LIVE_MAP=1 node server/index.ts &
 *   npx vite build --ssr data/stands.ts --outDir data/build/js && node data/build/js/stands.js 2027-08-02 ...
 * With `again` in front of the dates it only checks the places we have.
 * Names come from Overture Maps (OpenStreetMap contributors, ODbL). Towns already done are kept.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { base, features, roads } from '../server/sources.ts';
import { Around } from '../src/around.ts';
import { ECLIPSES, localEclipse, pathMargin, type Coming } from '../src/eclipse.ts';
import { km } from '../src/geo.ts';
import { loadGround } from '../src/ground.ts';
import { dayAt, Hills, judge, nearest } from '../src/judge.ts';
import { Atlas, type Place } from '../src/places.ts';
import { KINDS, type Kind, type PackedStand } from '../src/stands.ts';
import { placeOf, squareAt, USE } from '../src/tiles.ts';
import { EDGE } from '../src/words.ts';
import { ENGLISH, HAND, WRONG } from './looked.ts';
import { pretend } from './node.ts';
import { overpass } from './overpass.ts';

pretend(process.env.SQUARES ?? 'http://localhost:4186/');
const data = `${process.cwd()}/src/data/`;
const read = (f: string) => JSON.parse(readFileSync(data + f, 'utf8'));
const atlas = new Atlas(read('places.json'));

const Z = 13;
/** How far around a town, in km. */
const AROUND = 14;
/** Metres of open ground on every side of a place we name: phones, maps and heights are all a little off. */
const ROOM = 8;
/** What the map calls it, what it is here, how much people like to stand there. Hills turned out to be fields, capes cliffs. */
const LIKE: Record<string, [Kind, number]> = {
  'infrastructure/viewpoint': ['view', 3.4],
  'land/beach': ['beach', 3.3],
  'infrastructure/lighthouse': ['tower', 2.8],
  'infrastructure/defensive': ['tower', 2.4],
  'land_use/camp_site': ['camp', 2.5],
  'land_use/park': ['park', 2],
  'land_use/plaza': ['square', 1.6],
};
/** Sights that have an article of their own, straight from OpenStreetMap: the squares above leave them out. */
const OPEN =
  /^(castle|ruins|archaeological_site|fort|city_gate|citywalls|monument|tower|watchtower|temple|attraction|viewpoint)$/;
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]+$/u;
/** Names of plots, of kinds of places and of things nobody stands on. */
const JUNK =
  /_|\d{3,}|\p{Lu}{2,}\d|\b(rond[- ]point|roundabout|open space|r[ée]siden\w*|h[oô]tel|parking|school|kindergarten|tomb|port|museum|mus[ée]e|museo|th[ée][âa]tre|theat(re|er)|stade|stadium|ltd|shop|green|zone|sector|block|phase|lot|insurance|company|camp \d+|camp de jeunes|village|abandoned|centro comercial|cascade|waterfall|pont|bridge|puente)\b| \d$|\.$/iu;
/** What someone passing by typed for a name, a slip included; a riad is a guest house to most people, As Safa is indoors. */
const TYPED =
  /\bhiil\b|\b(beautiful|amazing|top view|view (of|from|in)|viewing|panoramic view|i love|with|gare|patio|bureau|tabac|club|caf[ée]|restaurant|street|road|riad|vente|resort|crémeries|des eaux|saloon|espace|aquatique|nerrose)\b|^(As Safa$|marché)/iu;
const KIND_ONLY =
  /^(the |le |la |el )?(city |public |town |central |main )?(park|parc|parque|plaza|place|square|beach|playa|plage|camping|campsite|viewpoint|mirador|hill|garden|gardens|playground|ruins|castle|fort|tower|lighthouse|monument|peak|summit|top|view|panorama|aussichtspunkt|mirante|miradouro)$/i;
const SHOUT = /\p{Lu}{4}/u;
/**
 * How far from its point on the map a place may be stood at, how far from a way to walk there, and how steep it may
 * be: metres down within 12. Where the map draws the place, its own outline counts.
 */
const NEAR: Record<Kind, [far: number, way: number, drop: number]> = {
  town: [420, 25, 6],
  beach: [420, 400, 6],
  view: [60, 25, 8],
  hill: [100, 60, 5],
  cape: [130, 100, 5],
  camp: [200, 60, 5],
  park: [300, 40, 5],
  square: [100, 60, 5],
  tower: [130, 60, 6],
  sight: [150, 60, 5],
};
type Shape = { x: number; y: number }[][];
type Spot = {
  name: string;
  kind: Kind;
  like: number;
  lat: number;
  lon: number;
  /** Its outline, in parts of one map tile. */
  on?: { x: number; y: number; extent: number; shape: Shape };
  /** The very point was looked at. */
  hand?: true;
};

function nameOf(p: Record<string, unknown>) {
  const names = JSON.parse(String(p.names ?? '{}')) as { primary?: string; common?: Record<string, string> };
  return tidy([names.primary, names.common?.en, names.common?.fr, names.common?.es]);
}
function tidy(some: (string | undefined)[]) {
  const name = some
    .find((n) => n && LATIN.test(n))
    ?.replace(/\s*[(/].*$/, '')
    .trim();
  return name && name.length > 2 && name.length < 34 && !JUNK.test(name) && !KIND_ONLY.test(name)
    ? (ENGLISH[name] ?? name[0].toUpperCase() + name.slice(1))
    : null;
}
type Element = {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
};
/** Asked one town at a time, and once only: the answers are kept. */
let turn: Promise<unknown> = Promise.resolve();
async function sights(town: Place) {
  const kept = `${process.cwd()}/data/raw/sights/${town.id}.json`;
  if (!existsSync(kept)) {
    const near = `around:${AROUND * 1000},${town.lat},${town.lon}`;
    const query = `(nwr(${near})[historic][wikidata][name];nwr(${near})[tourism~"^(attraction|viewpoint)$"][wikidata][name];);out center tags 400;`;
    const mine = turn.then(async () => writeFileSync(kept, JSON.stringify(await overpass<Element>(query))));
    turn = mine.catch(() => {});
    await mine;
  }
  return (JSON.parse(readFileSync(kept, 'utf8')) as Element[]).flatMap(({ tags, center, ...p }) => {
    const { lat, lon } = center ?? p;
    if (!lat || !lon || !OPEN.test(tags.historic ?? tags.tourism ?? '')) return [];
    const names = Object.keys(tags).filter((k) => k.startsWith('name:'));
    const name = tidy([tags['name:en'], tags.name, tags['name:fr'], tags['name:es']]);
    // Known in many languages is known to many people.
    return name ? [{ name, lat, lon, like: 1.9 + Math.min(2, names.length * 0.12) }] : [];
  });
}
/** Everything with a name around a town. */
async function named(town: Place): Promise<Spot[]> {
  const m = squareAt(town.lat, town.lon, Z);
  const side = (40075 * Math.cos((town.lat * Math.PI) / 180)) / 2 ** Z;
  const n = Math.ceil(AROUND / side);
  const keys: [number, number][] = [];
  for (let i = -n; i <= n; i++)
    for (let j = -n; j <= n; j++) keys.push([Math.floor(m.x) + i, Math.floor(m.y) + j]);
  const found = new Map<string, Spot & { far: number }>();
  await Promise.all(
    keys.map(async ([x, y]) => {
      const tile = await base(`${Z}/${x}/${y}`);
      for (const layer of ['land', 'land_use', 'infrastructure', 'water'])
        for (const f of features(tile, layer)) {
          let [kind, like] = LIKE[`${layer}/${f.properties.class}`] ?? [];
          const name = kind && nameOf(f.properties);
          if (!kind || !name || TYPED.test(name) || SHOUT.test(name)) continue;
          // The map calls many a square a park.
          if (kind === 'park' && /^(plaza|place|pla[çc]a|piazza)\b|\bsquare$/i.test(name)) kind = 'square';
          const [w, s, e, t] = f.bbox?.() ?? [0, 0, 0, 0];
          const at = placeOf(x + (w + e) / 2 / f.extent, y + (s + t) / 2 / f.extent, Z);
          const far = km(town.lat, town.lon, at.lat, at.lon);
          const key = `${kind}${name}`;
          if (far < AROUND && far < (found.get(key)?.far ?? 99))
            found.set(key, {
              name,
              kind,
              like: like!,
              ...at,
              far,
              on: f.type === 3 ? { x, y, extent: f.extent, shape: f.loadGeometry() } : undefined,
            });
        }
    }),
  );
  for (const { like, ...at } of await sights(town)) {
    const far = km(town.lat, town.lon, at.lat, at.lon);
    found.set(`sight${at.name}`, { ...at, kind: 'sight', like, far });
  }
  for (const [kind, name, lat, lon] of HAND[town.name] ?? [])
    found.set(`hand${name}`, { name, kind, like: 5, lat, lon, far: 0, hand: true });
  return [...found]
    .filter(([key, s]) => key.startsWith('hand') || !WRONG.has(`${town.name} ${s.name}`))
    .map(([, s]) => s);
}
/** How far a point is from the lines of a shape, in tile units, and whether it lies inside. */
function gap(shape: Shape, x: number, y: number) {
  let least = Infinity;
  let inside = false;
  for (const line of shape)
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const [u, v] = [b.x - a.x, b.y - a.y];
      const t = Math.max(0, Math.min(1, ((x - a.x) * u + (y - a.y) * v) / (u * u + v * v || 1)));
      least = Math.min(least, Math.hypot(a.x + u * t - x, a.y + v * t - y));
      if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / v) * u) inside = !inside;
    }
  return { least, inside };
}
/** Every street and path near a point: how far a place is from the nearest of them, and whether cars get in its way. */
async function ways(at: Point, park: boolean) {
  const z = 14;
  const m = squareAt(at.lat, at.lon, z);
  const side = (40075016 * Math.cos((at.lat * Math.PI) / 180)) / 2 ** z;
  const [i, j] = [Math.round(m.x) - 1, Math.round(m.y) - 1];
  const [lines, cars, lots]: Shape[] = [[], [], []];
  for (const [x, y] of [
    [i, j],
    [i + 1, j],
    [i, j + 1],
    [i + 1, j + 1],
  ])
    for (const f of features(await roads(`${z}/${x}/${y}`), 'segment'))
      if (f.properties.subtype === 'road') {
        const name = String(f.properties.class);
        const drawn = f
          .loadGeometry()
          .map((l) => l.map((p) => ({ x: (x + p.x / f.extent) * side, y: (y + p.y / f.extent) * side })));
        if ((park ? FOOT : WAY).test(name)) lines.push(...drawn);
        if (CARS.test(name)) cars.push(...drawn);
        if (name === 'service') lots.push(...drawn);
      }
  const place = (p: Point) => {
    const { x, y } = squareAt(p.lat, p.lon, z);
    return { x: x * side, y: y * side };
  };
  return {
    off: (p: Point) => gap(lines, place(p).x, place(p).y).least,
    /** In the street, in a car park, or in the middle of a roundabout. */
    traffic(p: Point) {
      const { x, y } = place(p);
      return gap(cars, x, y).least < 9 || gap(lots, x, y).least < 5 || ringed(cars, x, y);
    },
  };
}
/** Whether a road runs round a point in a circle. */
function ringed(cars: Shape, x: number, y: number) {
  const RAYS = 24;
  for (let again = 2; again >= 0; again--) {
    const hits: number[] = [];
    let [sx, sy] = [0, 0];
    for (let k = 0; k < RAYS; k++) {
      const [c, s] = [Math.cos((k / RAYS) * 2 * Math.PI), Math.sin((k / RAYS) * 2 * Math.PI)];
      let near = 70;
      for (const line of cars)
        for (let i = 1; i < line.length; i++) {
          const [ax, ay] = [line[i - 1].x - x, line[i - 1].y - y];
          const [u, v] = [line[i].x - line[i - 1].x, line[i].y - line[i - 1].y];
          const d = c * v - s * u;
          if (!d) continue;
          const [r, t] = [(ax * v - ay * u) / d, (ax * s - ay * c) / d];
          if (r > 0 && r < near && t >= 0 && t <= 1) near = r;
        }
      if (near === 70) continue;
      hits.push(near);
      sx += c * near;
      sy += s * near;
    }
    if (hits.length < RAYS - 3) return false;
    if (again) {
      // Seen from its own middle a circle is a circle.
      x += sx / hits.length;
      y += sy / hits.length;
      continue;
    }
    const mean = hits.reduce((a, b) => a + b) / hits.length;
    return Math.sqrt(hits.reduce((a, b) => a + (b - mean) ** 2, 0) / hits.length) < mean * 0.16;
  }
  return false;
}
const CARS = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|unknown)$/;
/** A park without a single path in it is a plan, or a wood. */
const FOOT = /^(footway|pedestrian|path|steps|cycleway|living_street)$/;
const WAY =
  /^(footway|pedestrian|path|steps|cycleway|track|living_street|residential|service|unclassified|tertiary)$/;
/** The square or the street a point is on, by its name. */
async function street(at: { lat: number; lon: number }): Promise<[Kind, string] | null> {
  const m = squareAt(at.lat, at.lon, Z);
  const key = `${Z}/${Math.floor(m.x)}/${Math.floor(m.y)}`;
  const side = (40075016 * Math.cos((at.lat * Math.PI) / 180)) / 2 ** Z;
  const off = (f: { extent: number; loadGeometry(): { x: number; y: number }[][] }) => {
    const { least, inside } = gap(f.loadGeometry(), (m.x % 1) * f.extent, (m.y % 1) * f.extent);
    return { inside, far: (least * side) / f.extent };
  };
  for (const f of features(await base(key), 'land_use')) {
    const [kind] = LIKE[`land_use/${f.properties.class}`] ?? [];
    const name = kind && nameOf(f.properties);
    if (kind && name && off(f).inside) return [/^park/i.test(name) ? 'park' : 'square', name];
  }
  let best: [number, string] = [25, ''];
  for (const f of features(await roads(key), 'segment')) {
    // Nobody stands and looks up in the middle of a fast road or on a bridge.
    const name = /^(motorway|trunk|primary)$/.test(String(f.properties.class)) ? null : nameOf(f.properties);
    const far =
      name && !/\b(bridge|pont|puente|tunnel|t[uú]nel|highway|autov[ií]a|route|carretera|tram)\b/i.test(name)
        ? off(f).far
        : Infinity;
    if (far < best[0]) best = [far, name!];
  }
  return best[1] ? ['town', best[1]] : null;
}

const round = (v: number) => Math.round(v * 1e5) / 1e5;
type Point = { lat: number; lon: number };
/** Everything that stands around a point, once it has all arrived. */
async function arrive(eclipse: Coming, hills: Hills, at: Point) {
  const day = dayAt(eclipse, at.lat, at.lon);
  let done = () => {};
  const all = new Promise<void>((r) => (done = r));
  let left = 9;
  const a = new Around(at.lat, at.lon, () => --left || done());
  const me = a.metres(at.lat, at.lon);
  a.follow(me.x, me.y, day.local.azimuth);
  await all;
  hills.from(at.lat, at.lon);
  return { a, day, me };
}
/** What somebody who goes to exactly this point reads there. */
async function holds(eclipse: Coming, hills: Hills, at: Point) {
  const { a, day, me } = await arrive(eclipse, hills, at);
  const here = judge(a, hills, day, me.x, me.y);
  return here.sight === 'clear' && here.on === 'ground' && !here.blind && a.walkable(a.cell(me.x, me.y));
}
/** Whether the sea is there at all: some beaches on the map are salt flats. */
function wet(a: Around, x: number, y: number) {
  for (let r = 10; r <= 90; r += 10)
    for (let t = 0; t < 6.28; t += 0.35)
      if (a.use[a.cell(x + Math.cos(t) * r, y + Math.sin(t) * r)] === USE.water) return true;
  return false;
}
/** The clear place nearest to a point, with room around it, on level ground, within the place itself and beside a path. */
async function check(eclipse: Coming, hills: Hills, from: Point, kind: Kind, on?: Spot['on']) {
  const { a, day, me } = await arrive(eclipse, hills, from);
  const [far, way, drop] = NEAR[kind];
  const { off, traffic } = await ways(from, kind === 'park');
  const to = nearest(a, hills, day, me.x, me.y, ROOM, (x, y) => {
    const h = a.land(x, y);
    for (let t = 0; t < 6.28; t += 0.785)
      if (h - a.land(x + Math.cos(t) * 12, y + Math.sin(t) * 12) > drop) return false;
    const p = a.place(x, y);
    if (off(p) > way || traffic(p)) return false;
    if (kind === 'beach' && !wet(a, x, y)) return false;
    if (!on) return Math.hypot(x - me.x, y - me.y) < far;
    const m = squareAt(p.lat, p.lon, Z);
    return gap(on.shape, (m.x - on.x) * on.extent, (m.y - on.y) * on.extent).inside;
  });
  if (!to || (!on && to.r > far)) return null;
  const { lat, lon } = a.place(to.x, to.y);
  const at = { lat: round(lat), lon: round(lon) };
  return (await holds(eclipse, hills, at)) ? { ...at, r: to.r } : null;
}

async function around(eclipse: Coming, town: Place): Promise<PackedStand[]> {
  const ground = await loadGround(town.lat, town.lon);
  const pack = (kind: Kind, name: string, at: { lat: number; lon: number }): PackedStand => [
    KINDS.indexOf(kind),
    name,
    at.lat,
    at.lon,
  ];
  const out: PackedStand[] = [];
  const centre = await check(eclipse, new Hills(ground), town, 'town');
  // One checked point is not a whole town: it goes by the name of its square or street, or not at all.
  const on = centre && (await street(centre));
  if (on && !WRONG.has(`${town.name} ${on[1]}`)) out.push(pack(on[0], on[1], centre));
  const spots = (await named(town)).filter((s) => pathMargin(eclipse, s.lat, s.lon) > 0);
  const longest = Math.max(1, ...spots.map((s) => localEclipse(eclipse, s.lat, s.lon).dark));
  const ranked = spots
    .map((s) => {
      const { dark, altitude, azimuth } = localEclipse(eclipse, s.lat, s.lon);
      const { x, y } = ground.local(s.lat, s.lon);
      const room = altitude - ground.skyline(x, y, azimuth).angle;
      const far = km(town.lat, town.lon, s.lat, s.lon);
      // Longer dark, open sky, and not at the end of the world.
      return { s, room, v: s.like + (2 * dark) / longest + Math.min(room, 10) * 0.08 - far / 12 };
    })
    .filter((r) => r.room > 2)
    .sort((a, b) => b.v - a.v);
  const by: Partial<Record<Kind, number>> = {};
  const kept: Spot[] = [];
  const left = new Set(ranked);
  for (let tries = 0; tries < 30 && kept.length < 6; tries++) {
    let best: (typeof ranked)[number] | null = null;
    const value = (r: (typeof ranked)[number]) => r.v - (by[r.s.kind] ?? 0) * 0.9;
    for (const r of left)
      if (!kept.some((k) => km(k.lat, k.lon, r.s.lat, r.s.lon) < 0.8) && (!best || value(r) > value(best)))
        best = r;
    if (!best) break;
    left.delete(best);
    const { s } = best;
    const hills = new Hills(ground);
    const at = s.hand && (await holds(eclipse, hills, s)) ? s : await check(eclipse, hills, s, s.kind, s.on);
    if (!at || out.some((o) => o[1] === s.name)) continue;
    by[s.kind] = (by[s.kind] ?? 0) + 1;
    kept.push(s);
    out.push(pack(s.kind, s.name, at));
  }
  return out;
}

/** The places we have, checked again: the judge learns. Those that fail go, unless there is a clear spot beside them. */
async function again(eclipse: Coming, town: Place, had: PackedStand[]) {
  const ground = await loadGround(town.lat, town.lon);
  const out: PackedStand[] = [];
  for (const [kind, name, lat, lon] of had) {
    const typed = JUNK.test(name) || TYPED.test(name) || SHOUT.test(name);
    if (typed || WRONG.has(`${town.name} ${name}`) || out.some((o) => o[1] === name)) {
      console.log(eclipse.date, town.name, 'not kept:', name);
      continue;
    }
    const hills = new Hills(ground);
    if (await holds(eclipse, hills, { lat, lon })) {
      out.push([kind, name, lat, lon]);
      continue;
    }
    const at = await check(eclipse, hills, { lat, lon }, KINDS[kind]);
    if (at) out.push([kind, name, at.lat, at.lon]);
    console.log(eclipse.date, town.name, name, at ? `moved ${Math.round(at.r)} m` : 'no longer');
  }
  return out;
}

/** The suggested towns, then every big one far from those: a hotel there with nowhere to walk to needs a place too. */
function townsOf(eclipse: Coming) {
  const towns = (read(`${eclipse.date}.json`).picks as [number, number][]).map(([id]) => atlas.places[id]);
  for (const p of [...atlas.places].sort((a, b) => b.people - a.people)) {
    if (p.people < 100e3) break;
    if (localEclipse(eclipse, p.lat, p.lon).dark < EDGE) continue;
    if (!towns.some((t) => km(t.lat, t.lon, p.lat, p.lon) < 20)) towns.push(p);
  }
  return towns;
}

const redo = process.argv.includes('again');
const dates = process.argv.slice(2).filter((d) => d !== 'again');
mkdirSync(`${data}stands`, { recursive: true });
mkdirSync('data/raw/sights', { recursive: true });
const chosen = dates.length ? dates.map((d) => ECLIPSES.find((e) => e.date === d)!) : ECLIPSES;
for (const eclipse of chosen) {
  const file = `${process.env.OUT ?? `${data}stands`}/${eclipse.date}.json`;
  const done: Record<string, PackedStand[]> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const towns = townsOf(eclipse);
  const todo = towns.filter((t) => (redo ? done[t.id]?.length : !done[t.id]));
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let t; (t = todo.shift());) {
        const t0 = Date.now();
        try {
          done[t.id] = await (redo ? again(eclipse, t, done[t.id]) : around(eclipse, t));
          console.log(
            eclipse.date,
            t.name,
            `${((Date.now() - t0) / 1000).toFixed(0)} s`,
            done[t.id].map((s) => `${KINDS[s[0]]}:${s[1]}`).join(', '),
          );
          writeFileSync(file, JSON.stringify(done));
        } catch (e) {
          console.log(eclipse.date, t.name, 'FAILED', String(e));
        }
      }
    }),
  );
}
