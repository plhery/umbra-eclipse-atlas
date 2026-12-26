// Our own search: every town, street, house number, hotel and beach along one path, in one SQLite file.
// data/names.ts makes that file from OpenStreetMap names; here it is only read.
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { CALLED } from '../src/lang/list.ts';

export type Found = {
  id: string;
  lat: number;
  lon: number;
  name: string;
  more: string;
  /** West, north, east, south: for a town or a region. */
  box?: [number, number, number, number];
  /** Not found the way it was typed, but under a name much like it. */
  loose?: true;
};

/** One spelling for everybody: no capitals, no accents, no vowel marks, one kind of Arabic alef. */
export const plain = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\p{M}\u0640‘’'`ʿʾ]/gu, '')
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Kilometres, roughly: good enough to say which of two is nearer. */
const far = (aLat: number, aLon: number, bLat: number, bLon: number) =>
  111 * Math.hypot(aLat - bLat, (aLon - bLon) * Math.cos((aLat * Math.PI) / 180));

/** How many letters to add, drop, change or swap to get from one word to another; 9 when it is more than two. */
export function apart(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let [older, old] = [[] as number[], Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(old[j] + 1, row[j - 1] + 1, old[j - 1] + +(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], older[j - 2] + 1);
    }
    if (Math.min(...row) > 2) return 9;
    [older, old] = [old, row];
  }
  return old[b.length];
}

type Row = {
  id: number;
  osm: string;
  name: string;
  more: string;
  lat: number;
  lon: number;
  box: string | null;
  weight: number;
  /** The number of a house, found in its street. */
  door?: string;
  /** Its country. Files from before the site spoke more than English have it in `more`. */
  land?: string;
  /** What it is called and where it is in the languages that say it otherwise: {"es":["Tánger","Rue de Fès 3, Tánger"]}. */
  said?: string | null;
  /** Hotel, beach or camp site. Older files don't tell. */
  kind?: string | null;
};
type Said = Record<string, [name: string, more: string]>;
const said = (r: Row): Said => (r.said ? JSON.parse(r.said) : {});
/** Everything it is called. */
const called = (r: Row) => [r.name, ...Object.values(said(r)).map(([name]) => name)].map(plain);
/** Places looked at before choosing the best: they come most important first. */
const MANY = 1500;
/** What a town weighs, at least. Streets, hotels and hamlets weigh less. */
const TOWN = 0.45;
const NUMBER = /^\d{1,4}\p{L}?$/u;
/** What people add to a name that the map may leave out, or say in another language. */
const KINDS = new Set(
  'hotel hostal hostel resort riad pension parador apartment apartments apartamento apartamentos airbnb spa beach playa plage praia pousada auberge gite camping the in at near de del la el los las le les di do da dos das em du des a au aux فندق شاطي منتجع مخيم شقه نزل'.split(
    ' ',
  ),
);
/** What people type for a kind of place, whatever its name says: "plage tarifa" is Playa Chica. */
const KIND = new Map(
  Object.entries({
    hotel: 'hotel hotels hoteles hoteis albergo alberghi فندق فنادق',
    beach: 'beach beaches playa playas plage plages praia praias strand strande spiaggia spiagge شاطي شواطي',
    camp: 'camping campings campsite campground campeggio campeggi campingplatz zeltplatz مخيم',
  }).flatMap(([kind, all]) => all.split(' ').map((w) => [w, kind] as const)),
);
/** The word in the search file that stands for all of them. */
export const markOf = (kind: string) => `zz${kind}`;
const kindOf = (word: string) => KIND.get(bareOf(word));
/** An Arabic street, called after the hotel on it more often than not. */
const STREET = /^(شارع|طريق|زقاق) /;
/** An Arabic word without its article. */
export const bareOf = (word: string) => (/^ال.{3}/.test(word) ? word.slice(2) : word);
const bare = (words: string[]) => words.filter((w) => !KINDS.has(w));

export class Names {
  private readonly match: StatementSync;
  private readonly house: StatementSync;
  private readonly words: StatementSync;
  private readonly named: StatementSync;

  constructor(file: string) {
    const db = new DatabaseSync(file, { readOnly: true });
    db.exec('PRAGMA mmap_size = 0; PRAGMA cache_size = -16000');
    this.match = db.prepare(
      `SELECT p.* FROM (SELECT rowid AS r FROM word WHERE word MATCH ? ORDER BY rowid LIMIT ${MANY}) JOIN place p ON p.id = r`,
    );
    this.named = db.prepare(
      'SELECT p.* FROM (SELECT rowid AS r FROM word WHERE word MATCH ? ORDER BY rowid LIMIT 5) JOIN place p ON p.id = r',
    );
    this.house = db.prepare('SELECT lat, lon, osm FROM house WHERE street = ? AND number = ?');
    this.words = db.prepare('SELECT w, n FROM known WHERE w >= ? AND w < ? AND length(w) BETWEEN ? AND ?');
  }

  /** All words must be there, one of them at least in the name or saying what it is; the last one may still be being typed. */
  private rows(words: string[]) {
    if (!words.length) return [];
    const marks: string[] = [];
    const each = words.map((w, i) => {
      const end = i === words.length - 1 && w.length > 1 ? '*' : '';
      // With the article or without it.
      const all = [...new Set([w, bareOf(w)])].map((s) => `"${s}"${end}`);
      const kind = kindOf(w);
      if (kind) marks.push(markOf(kind));
      return `(${[...all, ...(kind ? [markOf(kind)] : [])].join(' OR ')})`;
    });
    const named = [`name : (${each.join(' OR ')})`, ...marks].join(' OR ');
    return this.match.all(`(${named}) AND ${each.join(' AND ')}`) as unknown as Row[];
  }
  /** The known word most like one nobody ever wrote. */
  private mend(word: string, last: boolean) {
    if (word.length < 4 || NUMBER.test(word)) return word;
    if (this.match.get(`"${word}"${last ? '*' : ''}`)) return word;
    const most = word.length < 7 ? 1 : 2;
    let best = { w: word, score: Infinity };
    const to = last ? 40 : word.length + most;
    const close = this.words.all(word[0], word[0] + '\uffff', word.length - most, to) as {
      w: string;
      n: number;
    }[];
    for (const { w, n } of close) {
      const d = Math.min(apart(word, w), last ? apart(word, w.slice(0, word.length)) + 0.2 : 9);
      const score = d - Math.log10(n + 1) / 10;
      if (d <= most + 0.2 && score < best.score) best = { w, score };
    }
    return best.w;
  }

  find(asked: string, near: { lat: number; lon: number }, lang = 'en', limit = 8): Found[] {
    let words = plain(asked).split(' ').filter(Boolean).slice(0, 10);
    let found = this.look(words, near);
    const loose = !found.length;
    const without = () => {
      const rest = bare(words);
      if (!found.length && rest.length && rest.length < words.length) found = this.look(rest, near);
    };
    without();
    if (!found.length) {
      const mended = words.map((w, i) => this.mend(w, i === words.length - 1));
      if (mended.join() !== words.join()) found = this.look((words = mended), near);
      without();
    }
    // One word too many: whatever has all the others.
    if (!found.length && bare(words).length > 2)
      found = words
        .flatMap((_, i) => this.look(words.toSpliced(i, 1), near))
        .sort((a, b) => b.score - a.score);
    const lands = new Intl.DisplayNames(lang, { type: 'region' });
    const seen = new Set<string>();
    return found
      .map((r) => {
        const [name, more] = said(r)[lang] ?? [r.name, r.more];
        const land = r.land && (CALLED[`${lang} ${r.land}`] ?? lands.of(r.land));
        const all = [more, land !== name && land].filter(Boolean).join(lang === 'ar' ? '، ' : ', ');
        return { ...r, name: name + (r.door ?? ''), more: all };
      })
      .filter(({ name, more }) => !seen.has(name + more) && seen.add(name + more))
      .slice(0, limit)
      .map(({ osm, lat, lon, name, more, box }) => ({
        id: osm,
        lat,
        lon,
        name,
        more,
        ...(box && { box: JSON.parse(box) }),
        ...(loose && { loose }),
      }));
  }

  /** "hotel tetouan", "tetouan hotel": the town somebody names beside what they look for. */
  private town(words: string[]) {
    for (let n = Math.min(3, words.length - 1); n > 0; n--)
      for (const some of [words.slice(-n), words.slice(0, n)]) {
        const words = some.join(' ');
        const rows = this.named.all(
          `name : (${some.map((w) => `"${w}"`).join(' AND ')})`,
        ) as unknown as Row[];
        // Tanger for Tangier, Louxor for Luxor.
        const close = words.length > 4 ? 2 : 0;
        const town = rows.find((r) => r.weight >= TOWN && called(r).some((n) => apart(n, words) <= close));
        if (town) return town;
      }
  }

  private look(words: string[], near: { lat: number; lon: number }) {
    const town = this.town(words);
    const kinds = words.map(kindOf);
    const rated = (some: string[]) =>
      this.rows(some).map((r) => {
        // A hotel in Tarifa comes before a Hotel Tarifa elsewhere, and before a street called after a hotel.
        const right = !!r.kind && kinds.includes(r.kind);
        const there = town ? Math.exp(-far(town.lat, town.lon, r.lat, r.lon) / 12) : 0;
        const score = this.score(r, some.join(' '), near) + (right ? 0.5 + 1.8 * there : 0.8 * there);
        return { ...r, score };
      });
    const all = rated(words);
    // A number may be that of a house: find the street, then the door.
    for (const number of words.filter((w) => NUMBER.test(w))) {
      const some = rated(words.filter((w) => w !== number))
        .sort((a, b) => b.score - a.score)
        .slice(0, 60);
      for (const r of some) {
        const door = this.house.get(r.id, number) as { lat: number; lon: number; osm: string } | undefined;
        if (door) all.push({ ...r, ...door, door: ` ${number}`, box: null, score: r.score + 2 });
      }
      // Nobody mapped that door: the street is the next best thing.
      if (!all.length) all.push(...some);
    }
    return all.sort((a, b) => b.score - a.score);
  }
  private score(r: Row, asked: string, near: { lat: number; lon: number }) {
    const names = called(r);
    return (
      r.weight * 1.5 +
      (names.includes(asked) ? 1 : names.some((n) => n.startsWith(asked) || asked.startsWith(n)) ? 0.5 : 0) +
      (names.some((n) => STREET.test(n)) && !STREET.test(asked) ? -0.4 : 0) +
      0.6 * Math.exp(-far(near.lat, near.lon, r.lat, r.lon) / 150)
    );
  }
}
