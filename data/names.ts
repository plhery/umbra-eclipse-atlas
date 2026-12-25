// Makes the search file of one path: node data/names.ts 2027-08-02 <out.db> <dump.jsonl.zst>…
// The dumps are OpenStreetMap names prepared for Photon (JSON, one place a line), one file per region:
// https://download1.graphhopper.com/public/ → photon-dump-<region>-1.0-latest.jsonl.zst
// Reads them once from front to back and keeps what lies within WIDE kilometres of the path.
import { createReadStream, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { createZstdDecompress } from 'node:zlib';
import { plain } from '../server/names.ts';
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

const SPOKEN = ['en', 'es', 'fr', 'ar', 'de', 'it'];
const lands = SPOKEN.map((l) => new Intl.DisplayNames(l, { type: 'region' }));
const landOf = new Map<string, { name: string; words: string }>();
const land = (code: string) => {
  let one = landOf.get(code);
  if (!one) {
    const said = lands.map((l) => l.of(code.toUpperCase()) ?? '');
    landOf.set(code, (one = { name: said[0], words: said.join(' ') }));
  }
  return one;
};
const LATIN = /\p{Script=Latin}/u;
const OTHER = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]+/gu;
const flat = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(' ') : (v ?? ''));
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
/** The name to show: in English, or else in letters most people can read, or else as it is. */
function shown(of: Words, key = 'name') {
  const own = one(of[key]);
  const all = [of[`${key}:en`], own, of.int_name, of[`${key}:fr`], of[`${key}:es`], of[`${key}:de`]].map(one);
  const name = all.find((n) => n && LATIN.test(n));
  if (!name) return own ?? '';
  // Moroccan signs say everything three times.
  const latin = name
    .replace(OTHER, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–/|,()]+|[\s\-–/|,(]+$/g, '');
  return latin.replace(/[^\p{L}]/gu, '').length > 2 ? latin : name;
}
/** Every word once. */
const once = (s: string, but = '') => {
  const skip = new Set(but.split(' '));
  return [...new Set(plain(s).split(' '))].filter((w) => w && !skip.has(w)).join(' ');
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
const TOWNISH = new Set(['city', 'district', 'county', 'state', 'country']);
const NEVER = new Set(['route', 'power', 'telecom', 'emergency']);

rmSync(out, { force: true });
const db = new DatabaseSync(out, { defensive: false });
db.exec(`
  PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA cache_size = -200000; PRAGMA page_size = 4096;
  CREATE TABLE raw (id INTEGER PRIMARY KEY, osm TEXT, name TEXT, more TEXT, lat REAL, lon REAL, box TEXT,
    weight REAL, says TEXT, around TEXT);
  CREATE TABLE door (street INTEGER, number TEXT, lat REAL, lon REAL, osm TEXT);
`);
const put = db.prepare('INSERT INTO raw VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
const hang = db.prepare('INSERT INTO door VALUES (?, ?, ?, ?, ?)');
const streets = new Map<string, number>();
const count: Record<string, number> = {};
let [read, id, doors] = [0, 0, 0];

function keep(p: Raw) {
  const [lon, lat] = p.centroid;
  if (!near(lat, lon) || NEVER.has(p.osm_key)) return;
  const [a, home] = [p.address ?? {}, land(p.country_code)];
  const town = shown(a, 'city') || shown(a, 'county') || shown(a, 'state');
  const osm = p.object_type + p.object_id;
  const spot = [Math.round(lat * 1e6) / 1e6, Math.round(lon * 1e6) / 1e6] as const;
  const around = (name: string) => {
    const said = ['street', 'locality', 'district', 'city', 'county', 'state'].flatMap((k) => [
      a[k],
      ...SPOKEN.map((l) => a[`${k}:${l}`]),
    ]);
    return once([...said.map(flat), p.housenumber, p.postcode, home.words].join(' '), name);
  };
  const add = (name: string, says: string, more: (string | undefined)[], weight: number, box = false) => {
    const all = more.filter((m, i) => m && m !== name && more.indexOf(m) === i).join(', ');
    const b = box && p.bbox ? JSON.stringify(p.bbox.map((v) => Math.round(v * 1e4) / 1e4)) : null;
    put.run(++id, osm, name, all, ...spot, b, weight, says, around(says));
    count[p.country_code] = (count[p.country_code] ?? 0) + 1;
    return id;
  };
  const street = shown(a, 'street');
  const inTown = (name: string) => `${plain(name)}|${plain(flat(a.city) || flat(a.county))}`;
  if (p.name?.name && p.address_type === 'street') {
    // One street is many pieces on the map.
    const key = inTown(flat(p.name.name));
    if (!streets.has(key))
      streets.set(
        key,
        add(shown(p.name), once(Object.values(p.name).map(flat).join(' ')), [town, home.name], p.importance),
      );
  } else if (p.name && (p.name.name || p.name['name:en'])) {
    const liked = LIKED[`${p.osm_key} ${p.osm_value}`] ?? 0;
    const where = street && [street, p.housenumber].filter(Boolean).join(' ');
    const wide = TOWNISH.has(p.address_type);
    const names = once(Object.values(p.name).map(flat).join(' '));
    add(shown(p.name), names, [where, town, home.name], p.importance + liked + (wide ? 0.1 : 0), wide);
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
    streets.set(key, (at = add(street, said, [town, home.name], 0.05)));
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
  CREATE TABLE place (id INTEGER PRIMARY KEY, osm TEXT, name TEXT, more TEXT, lat REAL, lon REAL, box TEXT, weight REAL);
  CREATE TABLE turn (old INTEGER PRIMARY KEY, id INTEGER);
  BEGIN;
  INSERT INTO turn SELECT id, row_number() OVER (ORDER BY weight DESC, id) FROM raw;
  INSERT INTO place SELECT t.id, r.osm, r.name, r.more, r.lat, r.lon, r.box, round(r.weight, 4)
    FROM raw r JOIN turn t ON t.old = r.id ORDER BY t.id;
  CREATE TABLE house (street INTEGER, number TEXT, lat REAL, lon REAL, osm TEXT, PRIMARY KEY (street, number)) WITHOUT ROWID;
  INSERT OR IGNORE INTO house SELECT t.id, d.number, d.lat, d.lon, d.osm FROM door d JOIN turn t ON t.old = d.street
    WHERE d.number <> '' ORDER BY t.id, d.number;
  CREATE VIRTUAL TABLE word USING fts5(name, around, content='', detail=column, columnsize=0, prefix='2 3');
  INSERT INTO word (rowid, name, around) SELECT t.id, r.says, r.around FROM raw r JOIN turn t ON t.old = r.id ORDER BY t.id;
  INSERT INTO word (word) VALUES ('optimize');
  CREATE VIRTUAL TABLE temp.vocab USING fts5vocab(main, word, row);
  CREATE TABLE known (w TEXT PRIMARY KEY, n INTEGER) WITHOUT ROWID;
  INSERT INTO known SELECT term, doc FROM vocab WHERE length(term) > 3 AND term NOT GLOB '*[0-9]*' ORDER BY term;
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
