// Makes the search file of one path: node data/names.ts 2027-08-02 <out.db> <dump.jsonl.zst>…
// The dumps are OpenStreetMap names prepared for Photon (JSON, one place a line), one file per region:
// https://download1.graphhopper.com/public/ → photon-dump-<region>-1.0-latest.jsonl.zst
// Reads them once from front to back and keeps what lies within WIDE kilometres of the path.
import { createReadStream, readFileSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { createZstdDecompress } from 'node:zlib';
import { bareOf, markOf, plain } from '../server/names.ts';
import { ECLIPSES, pathMargin } from '../src/eclipse.ts';

const WIDE = 100;
const [date, out, ...dumps] = process.argv.slice(2);
const eclipse = ECLIPSES.find((e) => e.date === date)!;
const near = (lat: number, lon: number) => pathMargin(eclipse, lat, lon) > -WIDE / 6371;

type Words = Record<string, string | string[]>;
type Raw = {
  object_type: string;
  object_id: number;
  osm_key: string;
  osm_value: string;
  address_type: string;
  importance: number;
  name?: Words;
  housenumber?: string;
  postcode?: string;
  address?: Words;
  country_code: string;
  centroid: [number, number];
  bbox?: [number, number, number, number];
};

/** The languages of the site, and the two that may come next. */
const SPOKEN = ['en', 'es', 'fr', 'ar', 'de', 'it', 'pt'];
const [ENGLISH, ...OTHERS] = SPOKEN;
const lands = SPOKEN.map((l) => new Intl.DisplayNames(l, { type: 'region' }));
const landOf = new Map<string, string>();
/** A country in every language. */
const land = (code: string) => {
  let words = landOf.get(code);
  if (words === undefined)
    landOf.set(code, (words = lands.map((l) => l.of(code.toUpperCase()) ?? '').join(' ')));
  return words;
};
const LATIN = /\p{Script=Latin}/u;
const ARABIC = /\p{Script=Arabic}/u;
const NOT_LATIN = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]+/gu;
const NOT_ARABIC = /[^\p{Script=Arabic}\p{Script=Common}\p{Script=Inherited}]+/gu;
const flat = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(' ') : (v ?? ''));
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
/** Moroccan signs say everything three times: here in one kind of letters only. */
const only = (name: string, others: RegExp) => {
  const some = name
    .replace(others, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–/|,،()]+|[\s\-–/|,،(]+$/g, '');
  return some.replace(/[^\p{L}]/gu, '').length > 2 ? some : name;
};
/** What the site itself calls a town: whoever reads "طريفة" there types it here too, where the map says "طريف". */
const told = new Map<string, string>();
{
  const read = (file: string) =>
    JSON.parse(readFileSync(new URL(`../src/data/${file}`, import.meta.url), 'utf8'));
  const { names, countries } = read('places.json') as { names: string; countries: string };
  const towns = names.split('\n').map((n) => n.split('|')[0]);
  for (const l of OTHERS)
    for (const [i, name] of Object.entries<string>(read(`said/${l}.json`).towns)) {
      const town = `${plain(towns[+i])} ${countries.slice(+i * 2, +i * 2 + 2)}`;
      told.set(town, `${told.get(town) ?? ''} ${name.replace('|', ' ')}`);
    }
}
/** The name to show: in that language, or else the one on the spot, or else in letters its readers know. */
function shown(of: Words, key: string, lang: string): string {
  const own = one(of[key]);
  const said = one(of[`${key}:${lang}`]);
  if (lang === 'ar') {
    const name = [said, own].find((n) => n && ARABIC.test(n));
    return name ? only(name, NOT_ARABIC) : shown(of, key, ENGLISH);
  }
  const all = [said, own, one(of.int_name), ...['en', 'fr', 'es', 'de'].map((l) => one(of[`${key}:${l}`]))];
  const name = all.find((n) => n && LATIN.test(n));
  return name ? only(name, NOT_LATIN) : (own ?? '');
}
/** Every word once, in Arabic also without its article. */
const once = (s: string, but = '') => {
  const skip = new Set(but.split(' '));
  const all = plain(s)
    .split(' ')
    .flatMap((w) => [w, bareOf(w)]);
  return [...new Set(all)].filter((w) => w && !skip.has(w)).join(' ');
};

/** What people look for on a holiday, a little ahead of what they don't. */
const LIKED: Record<string, number> = {
  'natural beach': 0.16,
  'tourism viewpoint': 0.12,
  'tourism hotel': 0.12,
  'tourism resort': 0.12,
  'tourism camp_site': 0.1,
  'tourism hostel': 0.1,
  'tourism guest_house': 0.09,
  'tourism apartment': 0.06,
  'aeroway aerodrome': 0.1,
  'railway station': 0.06,
  'leisure marina': 0.06,
};
const KINDS: Record<string, string> = {
  'tourism hotel': 'hotel',
  'tourism motel': 'hotel',
  'tourism resort': 'hotel',
  'tourism hostel': 'hotel',
  'tourism guest_house': 'hotel',
  'leisure resort': 'hotel',
  'natural beach': 'beach',
  'leisure beach_resort': 'beach',
  'tourism camp_site': 'camp',
  'tourism caravan_site': 'camp',
};
const TOWNISH = new Set(['city', 'district', 'county', 'state', 'country']);
const NEVER = new Set(['route', 'power', 'telecom', 'emergency']);

rmSync(out, { force: true });
const db = new DatabaseSync(out, { defensive: false });
db.exec(`
  PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA cache_size = -200000; PRAGMA page_size = 4096;
  CREATE TABLE raw (id INTEGER PRIMARY KEY, osm TEXT, name TEXT, more TEXT, lat REAL, lon REAL, box TEXT,
    weight REAL, says TEXT, around TEXT, land TEXT, said TEXT, kind TEXT);
  CREATE TABLE door (street INTEGER, number TEXT, lat REAL, lon REAL, osm TEXT);
`);
const put = db.prepare('INSERT INTO raw VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
const hang = db.prepare('INSERT INTO door VALUES (?, ?, ?, ?, ?)');
const streets = new Map<string, number>();
const count: Record<string, number> = {};
let [read, id, doors] = [0, 0, 0];

function keep(p: Raw) {
  const [lon, lat] = p.centroid;
  if (!near(lat, lon) || NEVER.has(p.osm_key)) return;
  const [a, home] = [p.address ?? {}, land(p.country_code)];
  const town = (l: string) => shown(a, 'city', l) || shown(a, 'county', l) || shown(a, 'state', l);
  const osm = p.object_type + p.object_id;
  const spot = [Math.round(lat * 1e6) / 1e6, Math.round(lon * 1e6) / 1e6] as const;
  const around = (name: string) => {
    const said = ['street', 'locality', 'district', 'city', 'county', 'state'].flatMap((k) => [
      a[k],
      ...SPOKEN.map((l) => a[`${k}:${l}`]),
    ]);
    for (const city of new Set([flat(a.city), flat(a['city:en'])]))
      said.push(told.get(`${plain(city)} ${p.country_code.toUpperCase()}`));
    return once([...said.map(flat), p.housenumber, p.postcode, home].join(' '), name);
  };
  type In = (lang: string) => string;
  const add = (named: In, says: string, where: In, weight: number, box = false, kind = '') => {
    const as = (l: string) => {
      const [name, more] = [named(l), [where(l), town(l)]];
      const all = more.filter((m, i) => m && m !== name && more.indexOf(m) === i);
      return [name, all.join(l === 'ar' ? '، ' : ', ')];
    };
    const [name, more] = as(ENGLISH);
    const said = OTHERS.map((l) => [l, as(l)] as const).filter(([, s]) => s[0] !== name || s[1] !== more);
    const b = box && p.bbox ? JSON.stringify(p.bbox.map((v) => Math.round(v * 1e4) / 1e4)) : null;
    const others = said.length ? JSON.stringify(Object.fromEntries(said)) : null;
    const country = p.country_code.toUpperCase();
    const all = kind ? `${around(says)} ${markOf(kind)}` : around(says);
    put.run(++id, osm, name, more, ...spot, b, weight, says, all, country, others, kind || null);
    count[p.country_code] = (count[p.country_code] ?? 0) + 1;
    return id;
  };
  const nowhere = () => '';
  const street = (l: string) => shown(a, 'street', l);
  const inTown = (name: string) => `${plain(name)}|${plain(flat(a.city) || flat(a.county))}`;
  if (p.name?.name && p.address_type === 'street') {
    // One street is many pieces on the map.
    const key = inTown(flat(p.name.name));
    if (!streets.has(key))
      streets.set(
        key,
        add(
          (l) => shown(p.name!, 'name', l),
          once(Object.values(p.name).map(flat).join(' ')),
          nowhere,
          p.importance,
        ),
      );
  } else if (p.name && (p.name.name || p.name['name:en'])) {
    const what = `${p.osm_key} ${p.osm_value}`;
    const liked = LIKED[what] ?? 0;
    const where = (l: string) => street(l) && [street(l), p.housenumber].filter(Boolean).join(' ');
    const wide = TOWNISH.has(p.address_type);
    const names = once(Object.values(p.name).map(flat).join(' '));
    add(
      (l) => shown(p.name!, 'name', l),
      names,
      where,
      p.importance + liked + (wide ? 0.1 : 0),
      wide,
      KINDS[what],
    );
  }
  if (!p.housenumber || !a.street) return;
  const key = inTown(flat(a.street));
  let at = streets.get(key);
  if (!at) {
    const said = once(
      Object.entries(a)
        .filter(([k]) => k.startsWith('street'))
        .map(([, v]) => flat(v))
        .join(' '),
    );
    streets.set(key, (at = add(street, said, nowhere, 0.05)));
  }
  for (const number of p.housenumber.split(/[;,]/))
    (hang.run(at, plain(number).replace(/ /g, ''), ...spot, osm), doors++);
}

db.exec('BEGIN');
const t0 = Date.now();
for (const dump of dumps) {
  const lines = createInterface({
    input: createReadStream(dump).pipe(createZstdDecompress()),
    crlfDelay: Infinity,
  });
  for await (const line of lines) {
    // Where it is comes near the end of the line: look there first, most of it is too far away.
    const at = /"centroid":\[(-?[\d.eE-]+),(-?[\d.eE-]+)\]/.exec(line);
    if (!at) continue;
    read++;
    const places = JSON.parse(
      near(+at[2], +at[1]) || line.indexOf('"centroid"', at.index + 9) > 0 ? line : '{}',
    );
    for (const p of (places.content ?? []) as Raw[]) keep(p);
  }
  console.error(dump, `${read} lines, ${id} kept, ${doors} doors, ${Math.round((Date.now() - t0) / 1000)} s`);
}
streets.clear();
// The most important first: the search looks at the first ones it meets.
db.exec(`
  COMMIT;
  CREATE TABLE place (id INTEGER PRIMARY KEY, osm TEXT, name TEXT, more TEXT, lat REAL, lon REAL, box TEXT, weight REAL,
    land TEXT, said TEXT, kind TEXT);
  CREATE TABLE turn (old INTEGER PRIMARY KEY, id INTEGER);
  BEGIN;
  INSERT INTO turn SELECT id, row_number() OVER (ORDER BY weight DESC, id) FROM raw;
  INSERT INTO place SELECT t.id, r.osm, r.name, r.more, r.lat, r.lon, r.box, round(r.weight, 4), r.land, r.said, r.kind
    FROM raw r JOIN turn t ON t.old = r.id ORDER BY t.id;
  CREATE TABLE house (street INTEGER, number TEXT, lat REAL, lon REAL, osm TEXT, PRIMARY KEY (street, number)) WITHOUT ROWID;
  INSERT OR IGNORE INTO house SELECT t.id, d.number, d.lat, d.lon, d.osm FROM door d JOIN turn t ON t.old = d.street
    WHERE d.number <> '' ORDER BY t.id, d.number;
  CREATE VIRTUAL TABLE word USING fts5(name, around, content='', detail=column, columnsize=0, prefix='2 3');
  INSERT INTO word (rowid, name, around) SELECT t.id, r.says, r.around FROM raw r JOIN turn t ON t.old = r.id ORDER BY t.id;
  INSERT INTO word (word) VALUES ('optimize');
  CREATE VIRTUAL TABLE temp.vocab USING fts5vocab(main, word, row);
  CREATE TABLE known (w TEXT PRIMARY KEY, n INTEGER) WITHOUT ROWID;
  INSERT INTO known SELECT term, doc FROM vocab WHERE length(term) > 3 AND term NOT GLOB '*[0-9]*'
    AND term NOT IN (${[...new Set(Object.values(KINDS))].map((k) => `'${markOf(k)}'`).join()}) ORDER BY term;
  DROP TABLE raw; DROP TABLE door; DROP TABLE turn;
  COMMIT;
  VACUUM;
`);
const n = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
console.log(
  JSON.stringify({
    places: n('SELECT count(*) n FROM place'),
    houses: n('SELECT count(*) n FROM house'),
    words: n('SELECT count(*) n FROM known'),
    countries: Object.fromEntries(Object.entries(count).sort((a, b) => b[1] - a[1])),
    seconds: Math.round((Date.now() - t0) / 1000),
  }),
);
db.close();
