/**
 * Turns the raw downloads into what the site loads:
 *   src/data/places.json          towns to search and to print on the map
 *   src/data/<eclipse date>.json  usual weather along the path, and towns worth suggesting
 *   src/data/spots/<date>.json    named peaks, capes, beaches and castles along the path
 *   data/build/towns.json         the suggested towns, for data/ground.py
 *
 * Usage: node data/bake.ts   (after data/clouds.py; GeoNames files go in data/raw)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { ECLIPSES, localEclipse, pathMargin } from '../src/eclipse.ts';
import { km } from '../src/geo.ts';
import { SUGGEST } from './suggest.ts';

const here = new URL('.', import.meta.url);
const out = new URL('../src/data/', here);
mkdirSync(out, { recursive: true });

// ---- places
/** English names where GeoNames lists the local one. */
const ENGLISH: Record<string, string> = {
  'Köln,DE': 'Cologne',
  'Frankfurt am Main,DE': 'Frankfurt',
  'Makkah,SA': 'Mecca',
  'Madinah,SA': 'Medina',
  'Gent,BE': 'Ghent',
  'Brugge,BE': 'Bruges',
  'Luzern,CH': 'Lucerne',
  'Pátra,GR': 'Patras',
  'Irákleion,GR': 'Heraklion',
  'Thessaloníki,GR': 'Thessaloniki',
  'Århus,DK': 'Aarhus',
  'Al-Kharijah,EG': 'Kharga',
  'Al Fayyum,EG': 'Faiyum',
  'Sevilla,ES': 'Seville',
  'Palma,ES': 'Palma de Mallorca',
  'New York City,US': 'New York',
  'Zürich,CH': 'Zurich',
  'Genève,CH': 'Geneva',
  'Cadiz,ES': 'Cádiz',
  'Qina,EG': 'Qena',
  'Sīwah,EG': 'Siwa',
  'Al Quşayr,EG': 'El Quseir',
  'Sūhāj,EG': 'Sohag',
  'Chefchaouene,MA': 'Chefchaouen',
  'Chefchaouen,MA': 'Chefchaouen',
};
/** GeoNames keeps scholarly accents (Samālūţ) nobody writes on a map. */
const plain = (name: string, country: string) =>
  /TR|RO|MD|LV|LT|PL|VN|AZ/.test(country) ||
  !/[\u0300-\u036fāīūēōţḩḑşẕḏṭṣẖʼ‘’]|\p{Script=Arabic}/iu.test(name)
    ? name
    : name.normalize('NFD').replace(/[\u0300-\u036f‘’ʼ]| *\p{Script=Arabic}+/gu, '');
/** Other names people type. */
const ALSO: Record<string, string> = {
  'Munich,DE': 'München',
  'Cologne,DE': 'Köln',
  'Rome,IT': 'Roma',
  'Milan,IT': 'Milano',
  'Florence,IT': 'Firenze',
  'Naples,IT': 'Napoli',
  'Turin,IT': 'Torino',
  'Venice,IT': 'Venezia',
  'Genoa,IT': 'Genova',
  'Lisbon,PT': 'Lisboa',
  'Porto,PT': 'Oporto',
  'Vienna,AT': 'Wien',
  'Prague,CZ': 'Praha',
  'Warsaw,PL': 'Warszawa',
  'Copenhagen,DK': 'København',
  'Gothenburg,SE': 'Göteborg',
  'Athens,GR': 'Athina',
  'Brussels,BE': 'Bruxelles Brussel',
  'Antwerp,BE': 'Antwerpen Anvers',
  'Ghent,BE': 'Gent Gand',
  'Bruges,BE': 'Brugge',
  'Lucerne,CH': 'Luzern',
  'Frankfurt,DE': 'am Main',
  'Mecca,SA': 'Makkah',
  'Medina,SA': 'Madinah',
  'Geneva,CH': 'Genève Genf',
  'London,GB': 'Londres',
  'Seville,ES': 'Sevilla',
  'The Hague,NL': 'Den Haag',
  'Moscow,RU': 'Moskva',
  'Cairo,EG': 'Le Caire',
  'Algiers,DZ': 'Alger',
  'Tangier,MA': 'Tanger Tangiers',
  'Marrakesh,MA': 'Marrakech',
  'Bucharest,RO': 'București',
  'Belgrade,RS': 'Beograd',
  'Basel,CH': 'Bâle',
  'Bern,CH': 'Berne',
  'Nice,FR': 'Nizza',
  'Palma de Mallorca,ES': 'Majorca',
  'Donostia / San Sebastián,ES': 'San Sebastian',
};
type Town = {
  name: string;
  also: string;
  lat: number;
  lon: number;
  country: string;
  people: number;
  zone: string;
};
const rows = (f: string) =>
  readFileSync(new URL('raw/' + f, here), 'utf8')
    .trimEnd()
    .split('\n')
    .map((l) => l.split('\t'));
/** Towns GeoNames puts on the wrong island: this one is a suburb of Auckland. */
const LOST = ['Waikowhai,NZ'];
const seen = new Set<string>();
const towns: Town[] = [];
const bare = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f‘’ʼ]/g, '')
    .toLowerCase();
const wanted = new Set(
  Object.values(SUGGEST).flatMap((by) =>
    Object.entries(by).flatMap(([c, l]) => l.map((n) => `${bare(n)},${c}`)),
  ),
);
/** The two eclipses everybody is asking about get every village; the others get towns. */
const VILLAGES = ['2027-08-02', '2028-07-22'];
for (const [file, small] of [
  ['cities15000.txt', false],
  ['cities500.txt', true],
] as const)
  for (const r of rows(file)) {
    if (
      seen.has(r[0]) ||
      LOST.includes(`${r[1]},${r[8]}`) ||
      /^PPL[XHQW]/.test(r[7]) ||
      /^(Paris|Lyon|Marseille) \d/.test(r[1])
    )
      continue;
    const lat = +r[4],
      lon = +r[5],
      people = +r[14];
    const name = ENGLISH[`${r[1]},${r[8]}`] ?? plain(r[1], r[8]);
    const asked = wanted.has(`${bare(name)},${r[8]}`);
    const near = (e: (typeof ECLIPSES)[number], by: number) => pathMargin(e, lat, lon) > by;
    if (!asked && people < 40000) {
      if (people < 500) continue;
      const kept =
        ECLIPSES.some((e) => VILLAGES.includes(e.date) && near(e, -0.004)) ||
        (people >= 5000 && ECLIPSES.some((e) => near(e, -0.002)));
      if (!kept) continue;
    }
    seen.add(r[0]);
    towns.push({
      name,
      also: ALSO[`${name},${r[8]}`] ?? '',
      lat,
      lon,
      country: r[8],
      people,
      zone: r[17],
    });
  }
towns.sort((a, b) => b.people - a.people);
const zones = [...new Set(towns.map((t) => t.zone))];
const round = (v: number, k: number) => Math.round(v * k) / k;
// One text column per field compresses far better than an array of rows.
writeFileSync(
  new URL('places.json', out),
  JSON.stringify({
    zones,
    names: towns.map((t) => (t.also ? `${t.name}|${t.also}` : t.name)).join('\n'),
    countries: towns.map((t) => t.country).join(''),
    lat: towns.map((t) => Math.round(t.lat * 1000)),
    lon: towns.map((t) => Math.round(t.lon * 1000)),
    zone: towns.map((t) => zones.indexOf(t.zone)),
    people: towns.map((t) => +t.people.toPrecision(2)),
  }),
);

// ---- eclipses
const suggested = new Map<
  string,
  { lat: number; lon: number; name: string; country: string; date: string }
>();
const spotRows = readFileSync(new URL('raw/spots.tsv', here), 'utf8').trimEnd().split('\n');
mkdirSync(new URL('spots/', out), { recursive: true });
/** What people stand on, best first, as one letter each. */
const KINDS: Record<string, [string, number]> = {
  OBPT: ['v', 6],
  CSTL: ['c', 4.2],
  LTHSE: ['l', 4.4],
  VLC: ['p', 4],
  MT: ['p', 3],
  PK: ['p', 3.2],
  HLL: ['h', 2.4],
  MESA: ['p', 3],
  BUTE: ['p', 3],
  CAPE: ['k', 2.8],
  BCH: ['b', 3.6],
  DUNE: ['d', 3],
  PASS: ['s', 2.2],
};
const spots = spotRows.map((l) => {
  const [, name, lat, lon, code, country, up, dem] = l.split('\t');
  return { name, lat: +lat, lon: +lon, code, country, up: +up || +dem || 0 };
});
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{M}ʼ‘’]+$/u;

for (const eclipse of ECLIPSES) {
  const { date } = eclipse;
  // Usual weather, on the 0.25 degree squares the shadow touches: runs of [row, first column, how many].
  const hours = new Map<number, { clear: Uint8Array; warm: Int8Array }>();
  for (const f of readdirSync(new URL('build/', here))) {
    const m = f.startsWith(`clouds-${date}-`) && /-(-?\d+)\.npy$/.exec(f.slice(17));
    if (!m) continue;
    const warm = new URL(`build/${f.replace('clouds', 'warm')}`, here);
    if (!existsSync(warm)) continue;
    const w = readFileSync(warm).subarray(128);
    hours.set(+m[1], {
      clear: readFileSync(new URL(`build/${f}`, here)).subarray(128),
      warm: new Int8Array(w.buffer, w.byteOffset, w.length),
    });
  }
  const known = [...hours.keys()];
  const weather = (lat: number, lon: number) => {
    const h = (localEclipse(eclipse, lat, lon).max - Date.parse(date)) / 3600e3;
    const at = hours.get(known.reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a)))!;
    const i = Math.round((90 - lat) * 4) * 1440 + ((Math.round(lon * 4) + 1440) % 1440);
    return { clear: at.clear[i], warm: at.warm[i] };
  };
  const runs: number[] = [];
  const clear: number[] = [];
  const warm: number[] = [];
  if (known.length)
    for (let j = 24; j < 640; j++) {
      let open = false;
      for (let i = 0; i < 1440; i++) {
        const lat = 90 - j / 4;
        const lon = i / 4 - 180;
        if (pathMargin(eclipse, lat, lon) < -0.006) {
          open = false;
          continue;
        }
        if (!open) runs.push(j, i, 0);
        open = true;
        runs[runs.length - 1]++;
        const w = weather(lat, lon);
        clear.push(w.clear);
        warm.push(w.warm);
      }
    }
  else console.log('  no weather yet for', date);

  // Towns worth the trip, scored by clear skies and length of the dark.
  const picks: number[][] = [];
  const said: string[] = [];
  for (const [country, names] of Object.entries(SUGGEST[date] ?? {}))
    for (const name of names) {
      const i = towns.findIndex((t) => t.country === country && bare(t.name) === bare(name));
      const l = i < 0 ? null : localEclipse(eclipse, towns[i].lat, towns[i].lon);
      if (!l || l.dark < Math.min(45, eclipse.longest * 0.2)) {
        said.push(`${name} ${l ? l.dark.toFixed(0) + ' s' : 'unknown'}`);
        continue;
      }
      const { lat, lon } = towns[i];
      // A Sun on the horizon is easily lost behind a hill.
      const high = Math.min(1, 0.55 + l.altitude / 25);
      const sky = known.length ? weather(lat, lon).clear / 100 : 0.5;
      picks.push([i, round(sky * high * Math.min(1, l.dark / Math.min(150, eclipse.longest * 0.7)), 1000)]);
    }
  picks.sort((a, b) => b[1] - a[1]);
  const base64 = (a: number[]) => Buffer.from(Int8Array.from(a).buffer).toString('base64');
  writeFileSync(
    new URL(`${date}.json`, out),
    JSON.stringify({ runs, clear: base64(clear), warm: base64(warm), picks }),
  );
  for (const [i] of picks.slice(0, date < '2031' ? 40 : 6)) {
    const { lat, lon, name, country } = towns[i];
    if ([...suggested.values()].every((s) => km(s.lat, s.lon, lat, lon) > 9))
      suggested.set(`${lat},${lon}`, { lat, lon, name, country, date });
  }

  // Named places to stand on: the best few of every small square.
  const cells = new Map<string, { s: (typeof spots)[number]; score: number }[]>();
  for (const s of spots) {
    if (!KINDS[s.code] || !LATIN.test(s.name) || s.name.length > 34) continue;
    if (pathMargin(eclipse, s.lat, s.lon) < 0) continue;
    const key = `${Math.floor(s.lat / 0.2)},${Math.floor(s.lon / 0.2)}`;
    const list = cells.get(key) ?? [];
    list.push({ s, score: KINDS[s.code][1] + Math.min(1.5, s.up / 1500) });
    cells.set(key, list);
  }
  // Around suggested towns OpenStreetMap knows better: viewpoints, beaches, and whether a road goes there.
  const mapped = (
    existsSync(new URL('build/osm/', here)) ? readdirSync(new URL('build/osm/', here)) : []
  ).flatMap((f) => {
    const [lat, lon] = f
      .replace('.json', '')
      .split('_')
      .map((v) => +v / 100);
    if (pathMargin(eclipse, lat, lon) < -0.002) return [];
    const list = JSON.parse(readFileSync(new URL(`build/osm/${f}`, here), 'utf8')) as {
      name: string;
      kind: string;
      lat: number;
      lon: number;
      up: number;
      road?: number;
    }[];
    return [{ lat, lon, list }];
  });
  const inTown = (a: { lat: number; lon: number }) =>
    mapped.some(
      (m) => m.list.length > 7 && Math.abs(a.lat - m.lat) < 0.17 && km(a.lat, a.lon, m.lat, m.lon) < 19,
    );
  type Kept = { name: string; kind: string; lat: number; lon: number; up: number; road: string };
  const taken = new Set<string>();
  const fromMap: Kept[] = mapped
    .flatMap((m) => m.list)
    .filter(
      (s) => pathMargin(eclipse, s.lat, s.lon) > 0 && !taken.has(s.name + s.lat) && taken.add(s.name + s.lat),
    )
    .map((s) => ({ ...s, road: s.road === 150 ? '0' : s.road === 700 ? '1' : s.road === 9999 ? '2' : '9' }));
  const chosen = [...cells.values()].flatMap((l) => {
    l.sort((a, b) => b.score - a.score);
    const by: Record<string, number> = {};
    return l.filter(({ s }) => (by[KINDS[s.code][0]] = (by[KINDS[s.code][0]] ?? 0) + 1) <= 3).slice(0, 7);
  });
  const kept: Kept[] = [
    ...fromMap,
    ...chosen
      .filter(({ s }) => !inTown(s))
      .map(({ s }) => ({
        name: plain(s.name, s.country),
        kind: KINDS[s.code][0],
        lat: s.lat,
        lon: s.lon,
        up: s.up,
        road: '9',
      })),
  ].sort((a, b) => a.lat - b.lat);
  writeFileSync(
    new URL(`spots/${date}.json`, out),
    JSON.stringify({
      names: kept.map((s) => s.name).join('\n'),
      kinds: kept.map((s) => s.kind).join(''),
      lat: kept.map((s, i) => Math.round(s.lat * 1e4) - (i ? Math.round(kept[i - 1].lat * 1e4) : 0)),
      lon: kept.map((s) => Math.round(s.lon * 1e4)),
      up: kept.map((s) => Math.max(0, Math.round(s.up))),
      road: kept.map((s) => s.road).join(''),
    }),
  );
  console.log(
    `${date} ${eclipse.kind}: ${clear.length} weather squares, ${kept.length} spots, picks:`,
    picks.map(([i, s]) => `${towns[i].name} ${s}`).join(', '),
    said.length ? `\n   left out: ${said.join(', ')}` : '',
  );
}
writeFileSync(new URL('build/towns.json', here), JSON.stringify([...suggested.values()]));
console.log('towns', towns.length, 'suggested', suggested.size);
