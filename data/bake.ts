/**
 * Turns the raw downloads into what the site loads:
 *   src/data/places.json          towns to search and to print on the map
 *   src/data/<eclipse date>.json  usual weather along the path, and towns worth suggesting
 *
 * Usage: node data/bake.ts && node data/rooms.ts   (after data/clouds.py; GeoNames files go in data/raw)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { ECLIPSES, localEclipse, pathMargin } from '../src/eclipse.ts';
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
  'Chui,UY': 'Chuy',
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
/** The eclipses people are asking about get every village; the others get towns. */
const VILLAGES = ['2027-02-06', '2027-08-02', '2028-07-22'];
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
/** Beach towns GeoNames counts nobody in, from OpenStreetMap: they are where people will go in February 2027. */
const MISSED: [name: string, country: string, lat: number, lon: number, people: number, zone: string][] = [
  ['Las Grutas', 'AR', -40.8031, -65.0812, 4487, 'America/Argentina/Salta'],
  ['Punta del Diablo', 'UY', -34.0449, -53.5398, 2014, 'America/Montevideo'],
  ['La Pedrera', 'UY', -34.5915, -54.1269, 315, 'America/Montevideo'],
  ['José Ignacio', 'UY', -34.8448, -54.6377, 148, 'America/Montevideo'],
  ['Cabo Polonio', 'UY', -34.4029, -53.7825, 128, 'America/Montevideo'],
  ['Ada Foah', 'GH', 5.7816, 0.6332, 0, 'Africa/Accra'],
  ['Kokrobite', 'GH', 5.4977, -0.3649, 0, 'Africa/Accra'],
  ['Busua', 'GH', 4.8067, -1.9389, 0, 'Africa/Accra'],
  ['Assinie-Mafia', 'CI', 5.1351, -3.2917, 0, 'Africa/Abidjan'],
];
for (const [name, country, lat, lon, people, zone] of MISSED)
  towns.push({ name, also: '', lat, lon, country, people, zone });
towns.sort((a, b) => b.people - a.people);
const zones = [...new Set(towns.map((t) => t.zone))];
const round = (v: number, k: number) => Math.round(v * k) / k;
// Towns are known by their place in this list: what we already know about them moves along.
const old = JSON.parse(readFileSync(new URL('places.json', out), 'utf8'));
const mark = (lat: number, lon: number, name: string) =>
  `${Math.round(lat * 1000)},${Math.round(lon * 1000)},${name}`;
const now = new Map(towns.map((t, i) => [mark(t.lat, t.lon, t.name), i]));
const moved = (old.names as string).split('\n').map((n, i) =>
  // The latitude and longitude are kept in thousandths of a degree.
  now.get(mark(old.lat[i] / 1000, old.lon[i] / 1000, n.split('|')[0])),
);
const renumber = (file: URL) => {
  if (!existsSync(file)) return;
  const all = Object.entries(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>);
  const kept = all.flatMap(([id, v]) => (moved[+id] === undefined ? [] : [[moved[+id], v]]));
  if (kept.length < all.length) console.log(file.pathname, 'lost', all.length - kept.length, 'towns');
  writeFileSync(file, JSON.stringify(Object.fromEntries(kept)));
};
for (const f of readdirSync(new URL('stands/', out))) renumber(new URL(`stands/${f}`, out));
renumber(new URL('raw/rooms.json', here));
const asked = new URL('raw/sights/', here);
if (existsSync(asked)) {
  const all = readdirSync(asked).map((f) => [f, readFileSync(new URL(f, asked))] as const);
  for (const [f] of all) rmSync(new URL(f, asked));
  for (const [f, text] of all) writeFileSync(new URL(`${moved[parseInt(f)]}.json`, asked), text);
}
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
      // A Sun near the horizon is easily lost behind a house, a hill or the haze.
      const high = Math.min(1, 0.2 + l.altitude / 12);
      const sky = known.length ? weather(lat, lon).clear / 100 : 0.5;
      picks.push([i, round(sky * high * Math.min(1, l.dark / Math.min(150, eclipse.longest * 0.7)), 1000)]);
    }
  picks.sort((a, b) => b[1] - a[1]);
  const base64 = (a: number[]) => Buffer.from(Int8Array.from(a).buffer).toString('base64');
  writeFileSync(
    new URL(`${date}.json`, out),
    JSON.stringify({ runs, clear: base64(clear), warm: base64(warm), picks }),
  );
  console.log(
    `${date} ${eclipse.kind}: ${clear.length} weather squares, picks:`,
    picks.map(([i, s]) => `${towns[i].name} ${s}`).join(', '),
    said.length ? `\n   left out: ${said.join(', ')}` : '',
  );
}
console.log('towns', towns.length);
